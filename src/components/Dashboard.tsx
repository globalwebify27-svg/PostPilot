'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Power,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { PlatformIcon } from './PlatformIcon';
import { PlatformPreviews } from './PlatformPreviews';
import {
  HistoryAnalyticsReport,
  matchesDateFilter,
  type DateFilterOption,
  type PlatformFilterOption,
  type StatusFilterOption,
} from './HistoryAnalyticsReport';
import { type AspectRatioOption, type ChannelKey, ThumbnailGenerator } from './ThumbnailGenerator';
import { compressVideoInBrowser, shouldCompressVideo } from '@/lib/client/compressVideo';

interface VideoRecord {
  _id: string;
  title: string;
  mediaType?: 'video' | 'image';
  cloudinaryAssetId: string;
  cloudinaryUrl: string;
  storageStatus: 'stored' | 'deleting' | 'deleted' | 'missing';
  deletedAt: string | null;
  createdAt: string;
}

interface PublishingTaskRecord {
  _id: string;
  videoId: string;
  platform: 'youtube' | 'facebook' | 'instagram' | 'linkedin' | 'twitter';
  title: string;
  status: 'pending' | 'scheduled' | 'processing' | 'published' | 'failed';
  scheduledAt?: string;
  lastError: string | null;
  publishedUrl: string | null;
  createdAt: string;
}

interface AccountRecord {
  _id: string;
  platform: 'youtube' | 'facebook' | 'instagram' | 'linkedin' | 'twitter';
  accountName: string;
  externalAccountId: string;
}

interface NotificationRecord {
  _id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

interface HealthData {
  mongodb: { connected: boolean };
  cloudinary: { configured: boolean };
}

type PlatformKey = 'youtube' | 'facebook' | 'instagram' | 'linkedin' | 'twitter';
type TabKey = 'publish' | 'history' | 'accounts';

const YOUTUBE_CATEGORIES = [
  { id: '22', label: 'People & Blogs' },
  { id: '28', label: 'Science & Tech' },
  { id: '24', label: 'Entertainment' },
  { id: '27', label: 'Education' },
  { id: '10', label: 'Music' },
  { id: '20', label: 'Gaming' },
  { id: '17', label: 'Sports' },
];

export default function Dashboard() {
  const [authChecked, setAuthChecked] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<TabKey>('publish');
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [tasks, setTasks] = useState<PublishingTaskRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [health, setHealth] = useState<HealthData | null>(null);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [generatingMeta, setGeneratingMeta] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStage, setUploadStage] = useState<string>('Uploading video...');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [videoTitle, setVideoTitle] = useState('');
  const [commonDescription, setCommonDescription] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<'video' | 'image'>('video');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('16:9');
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailsByRatio, setThumbnailsByRatio] = useState<
    Partial<Record<AspectRatioOption, File>>
  >({});
  const [channelRatios, setChannelRatios] = useState<Record<ChannelKey, AspectRatioOption>>({
    youtube: '16:9',
    facebook: '9:16',
    instagram: '9:16',
    linkedin: '16:9',
    twitter: '16:9',
  });
  const [youtubeTags, setYoutubeTags] = useState('');
  const [youtubeCategory, setYoutubeCategory] = useState('22');
  const [youtubePrivacy, setYoutubePrivacy] = useState<'public' | 'unlisted' | 'private'>('public');
  const [socialHashtags, setSocialHashtags] = useState('');
  const [instagramTags, setInstagramTags] = useState('');

  const [selectedPlatforms, setSelectedPlatforms] = useState<Record<PlatformKey, boolean>>({
    youtube: true,
    facebook: false,
    instagram: false,
    linkedin: false,
    twitter: false,
  });
  const [selectedAccountIds, setSelectedAccountIds] = useState<Partial<Record<PlatformKey, string>>>({});
  const [dateFilter, setDateFilter] = useState<DateFilterOption>('today');
  const [customDate, setCustomDate] = useState('');
  const [platformFilter, setPlatformFilter] = useState<PlatformFilterOption>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [publishMode, setPublishMode] = useState<'now' | 'schedule'>('now');
  const [scheduleDateTime, setScheduleDateTime] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [videosRes, healthRes, accountsRes, notifRes] = await Promise.all([
        fetch('/api/videos', { cache: 'no-store' }),
        fetch('/api/health', { cache: 'no-store' }),
        fetch('/api/accounts', { cache: 'no-store' }),
        fetch('/api/notifications', { cache: 'no-store' }),
      ]);
      if (videosRes.ok) {
        const data = await videosRes.json();
        setVideos(data.videos ?? []);
        setTasks(data.tasks ?? []);
      }
      if (healthRes.ok) setHealth(await healthRes.json());
      if (accountsRes.ok) {
        const data = await accountsRes.json();
        setAccounts(data.accounts ?? []);
      }
      if (notifRes.ok) {
        const data = await notifRes.json();
        setNotifications(data.notifications ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      }
    } catch {
      // Ignore transient network or dev-server reload errors during background refresh
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthErr = params.get('oauth_error');
    const oauthOk = params.get('oauth_success');
    if (oauthErr) {
      setFeedback({ type: 'err', text: oauthErr });
      setActiveTab('accounts');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (oauthOk) {
      setFeedback({ type: 'ok', text: `Successfully connected ${oauthOk}!` });
      setActiveTab('accounts');
      window.history.replaceState({}, '', window.location.pathname);
    }

    async function checkSession() {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          setAdminEmail(data.email);
          await loadDashboard();
        }
      } finally {
        setAuthChecked(true);
      }
    }
    void checkSession();
  }, [loadDashboard]);

  // Auto-refresh live task status while any task is pending, processing, or scheduled
  useEffect(() => {
    if (!adminEmail) return;
    const hasActive = tasks.some((t) => t.status === 'pending' || t.status === 'processing');
    const hasScheduled = tasks.some((t) => t.status === 'scheduled');
    if (!hasActive && !hasScheduled) return;
    const timer = setInterval(
      () => {
        void loadDashboard();
      },
      hasActive ? 3000 : 30000
    );
    return () => clearInterval(timer);
  }, [adminEmail, tasks, loadDashboard]);

  useEffect(() => {
    setHistoryPage(1);
  }, [dateFilter, customDate, platformFilter, statusFilter, historySearch, pageSize]);

  const tasksByVideoId = useMemo(() => {
    const map = new Map<string, PublishingTaskRecord[]>();
    for (const t of tasks) {
      const list = map.get(t.videoId);
      if (list) list.push(t);
      else map.set(t.videoId, [t]);
    }
    return map;
  }, [tasks]);

  useEffect(() => {
    if (!videoFile) {
      setVideoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Invalid email or password');
        return;
      }
      setAdminEmail(data.email);
      await loadDashboard();
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setAdminEmail(null);
  }

  async function uploadDirectToCloudinary(
    file: File,
    resourceType: 'video' | 'image',
    folder: string,
    onProgress?: (pct: number) => void,
    ratio?: AspectRatioOption
  ): Promise<{ assetId: string; url: string; durationSeconds?: number; fileSizeBytes?: number }> {
    const sigRes = await fetch(
      `/api/cloudinary/signature?folder=${encodeURIComponent(folder)}&resourceType=${resourceType}${ratio ? `&aspectRatio=${encodeURIComponent(ratio)}` : ''
      }`
    );
    if (!sigRes.ok) throw new Error('Could not get upload signature');
    const sig = await sigRes.json();

    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', sig.apiKey);
    formData.append('timestamp', String(sig.timestamp));
    formData.append('signature', sig.signature);
    formData.append('folder', sig.folder);
    if (sig.transformation) {
      formData.append('transformation', sig.transformation);
    }
    if (sig.eager) {
      formData.append('eager', sig.eager);
    }
    if (sig.eagerAsync) {
      formData.append('eager_async', 'true');
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `https://api.cloudinary.com/v1_1/${sig.cloudName}/${resourceType}/upload`);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          const parsed = JSON.parse(xhr.responseText);
          resolve({
            assetId: parsed.public_id,
            url: parsed.secure_url,
            durationSeconds: typeof parsed.duration === 'number' ? parsed.duration : undefined,
            fileSizeBytes: typeof parsed.bytes === 'number' ? parsed.bytes : undefined,
          });
        } else {
          let detail = '';
          try {
            const errJson = JSON.parse(xhr.responseText);
            detail = errJson?.error?.message ? `: ${errJson.error.message}` : '';
          } catch {
            // ignore non-JSON error body
          }
          reject(new Error(`Upload failed (${xhr.status})${detail}`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload'));
      xhr.send(formData);
    });
  }

  async function handleAutoGenerateMetadata() {
    if (!videoFile) {
      setFeedback({ type: 'err', text: 'Select a video or photo first to auto-generate.' });
      return;
    }
    setGeneratingMeta(true);
    setFeedback(null);
    try {
      let imageBase64: string | undefined;
      if (videoPreviewUrl) {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (mediaType === 'image') {
            const img = new Image();
            img.src = videoPreviewUrl;
            await new Promise((r) => {
              img.onload = r;
            });
            ctx.drawImage(img, 0, 0, 640, 360);
            imageBase64 = canvas.toDataURL('image/jpeg', 0.8);
          } else {
            const vid = document.createElement('video');
            vid.muted = true;
            vid.src = videoPreviewUrl;
            await new Promise((r) => {
              vid.onloadeddata = () => {
                vid.currentTime = Math.min(1.5, (vid.duration || 2) / 3);
              };
              vid.onseeked = r;
            });
            ctx.drawImage(vid, 0, 0, 640, 360);
            imageBase64 = canvas.toDataURL('image/jpeg', 0.8);
          }
        }
      }

      const res = await fetch('/api/ai/generate-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          filename: videoFile.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate');

      if (data.title) setVideoTitle(data.title);
      if (data.description) setCommonDescription(data.description);
      if (Array.isArray(data.tags)) setYoutubeTags(data.tags.join(', '));
      if (Array.isArray(data.hashtags)) setSocialHashtags(data.hashtags.join(' '));
      setFeedback({
        type: 'ok',
        text:
          data.source === 'gemini'
            ? 'AI generated title, caption, tags, and thumbnail headline!'
            : 'Auto-filled title, caption, tags, and thumbnail headline!',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Auto-generate failed',
      });
    } finally {
      setGeneratingMeta(false);
    }
  }

  async function handlePublishVideo(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (!videoFile) {
      setFeedback({ type: 'err', text: 'Please select a video or photo file first.' });
      return;
    }

    const activePlatforms = (Object.keys(selectedPlatforms) as PlatformKey[]).filter(
      (p) => selectedPlatforms[p] && !(mediaType === 'image' && p === 'youtube')
    );
    if (activePlatforms.length === 0) {
      setFeedback({ type: 'err', text: 'Please select at least one supported platform.' });
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);
    setUploadStage(mediaType === 'image' ? 'Uploading photo...' : 'Uploading video...');

    try {
      let fileToUpload = videoFile;
      if (mediaType === 'video' && shouldCompressVideo(videoFile)) {
        fileToUpload = await compressVideoInBrowser(videoFile, (pct, stage) => {
          setUploadProgress(pct);
          setUploadStage(stage);
        });
        setUploadProgress(0);
        setUploadStage(
          `Uploading compressed video (${(fileToUpload.size / (1024 * 1024)).toFixed(1)} MB)...`
        );
      }

      const neededRatios = Array.from(
        new Set(activePlatforms.map((p) => channelRatios[p]))
      );
      const ratioFiles: Array<{ ratio: AspectRatioOption; file: File }> = [];
      for (const r of neededRatios) {
        const f = thumbnailsByRatio[r] || thumbnailFile;
        if (f) ratioFiles.push({ ratio: r, file: f });
      }

      // Upload main media + all needed thumbnails concurrently
      const [uploaded, ...thumbResults] = await Promise.all([
        uploadDirectToCloudinary(
          fileToUpload,
          mediaType,
          mediaType === 'image' ? 'postpilot/photos' : 'postpilot/videos',
          (pct) => setUploadProgress(pct),
          aspectRatio
        ),
        ...ratioFiles.map(async ({ ratio: r, file: f }) => ({
          ratio: r,
          res: await uploadDirectToCloudinary(f, 'image', 'postpilot/thumbnails'),
        })),
      ]);

      let thumbnailUrl: string | undefined;
      let thumbnailAssetId: string | undefined;
      const uploadedThumbByRatio: Partial<Record<AspectRatioOption, string>> = {};
      for (const item of thumbResults) {
        uploadedThumbByRatio[item.ratio] = item.res.url;
        if (!thumbnailUrl) {
          thumbnailUrl = item.res.url;
          thumbnailAssetId = item.res.assetId;
        }
      }

      const tagsList = youtubeTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const hashtagsList = socialHashtags
        .split(/[\s,]+/)
        .map((h) => h.trim())
        .filter(Boolean);
      const igTagList = instagramTags
        .split(/[\s,]+/)
        .map((u) => u.trim().replace(/^@+/, ''))
        .filter(Boolean);

      const platformsPayload = activePlatforms.map((p) => {
        const platformAccounts = accounts.filter((a) => a.platform === p);
        const chosenAccountId = selectedAccountIds[p] || platformAccounts[0]?._id;
        return {
          platform: p,
          socialAccountId: chosenAccountId,
          title: videoTitle || videoFile.name,
          description: commonDescription,
          caption: commonDescription,
          tags: p === 'youtube' ? tagsList : [],
          hashtags: p === 'youtube' ? [] : hashtagsList,
          instagramTags: p === 'instagram' ? igTagList : [],
          categoryId: youtubeCategory,
          privacyStatus: youtubePrivacy,
          thumbnailUrl: uploadedThumbByRatio[channelRatios[p]] || thumbnailUrl,
        };
      });

      if (publishMode === 'schedule') {
        const chosen = scheduleDateTime ? new Date(scheduleDateTime) : null;
        if (!chosen || Number.isNaN(chosen.getTime()) || chosen.getTime() <= Date.now() + 30_000) {
          setFeedback({
            type: 'err',
            text: 'Please choose a future date & time (at least 1 minute from now).',
          });
          setSubmitting(false);
          setUploadProgress(null);
          return;
        }
      }

      const res = await fetch('/api/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: videoTitle || videoFile.name,
          originalFilename: videoFile.name,
          mediaType,
          cloudinaryAssetId: uploaded.assetId,
          cloudinaryUrl: uploaded.url,
          thumbnailUrl,
          thumbnailAssetId,
          durationSeconds: uploaded.durationSeconds,
          fileSizeBytes: uploaded.fileSizeBytes,
          deferPublish: true,
          ...(publishMode === 'schedule' && scheduleDateTime
            ? { scheduledAt: new Date(scheduleDateTime).toISOString() }
            : {}),
          platforms: platformsPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to publish');

      const createdTasks: Array<{ _id: string; platform: string }> = data.tasks ?? [];

      setFeedback({
        type: 'ok',
        text: data.scheduled
          ? `Scheduled for ${new Date(scheduleDateTime).toLocaleString()} across ${createdTasks.length} platform(s)!`
          : `Uploaded! Publishing to ${createdTasks.length} platform(s) in parallel...`,
      });

      setVideoTitle('');
      setCommonDescription('');
      setVideoFile(null);
      setThumbnailFile(null);
      setYoutubeTags('');
      setSocialHashtags('');
      setInstagramTags('');
      setPublishMode('now');
      setScheduleDateTime('');
      setActiveTab('history');
      await loadDashboard();

      // Trigger immediately only if not scheduled for the future
      if (!data.scheduled) {
        void Promise.all(createdTasks.map((t) => runTaskUntilDone(t._id)));
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Something went wrong',
      });
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
      setUploadStage('Uploading video...');
    }
  }

  async function runTaskUntilDone(taskId: string) {
    for (let round = 0; round < 6; round++) {
      try {
        const res = await fetch(`/api/tasks/${taskId}/retry`, { method: 'POST' });
        const data = await res.json();
        await loadDashboard();
        if (!data.pending) {
          return { ok: res.ok, data };
        }
        await new Promise((r) => setTimeout(r, 3000));
      } catch {
        await loadDashboard();
        return { ok: false, data: { error: 'Network error while publishing' } };
      }
    }
    return { ok: false, data: { error: 'Still processing — click Retry in a moment' } };
  }

  async function handleRetry(taskId: string) {
    setFeedback(null);
    setTasks((prev) =>
      prev.map((t) => (t._id === taskId ? { ...t, status: 'processing', lastError: null } : t))
    );
    const { ok, data } = await runTaskUntilDone(taskId);
    setFeedback(
      ok
        ? { type: 'ok', text: 'Published successfully!' }
        : { type: 'err', text: data.error || 'Retry failed' }
    );
  }

  async function handleDeleteVideo(videoId: string) {
    setFeedback(null);
    const res = await fetch(`/api/videos/${videoId}`, { method: 'DELETE' });
    const data = await res.json();
    setFeedback(
      res.ok
        ? { type: 'ok', text: 'Video deleted from Cloudinary. Post links preserved.' }
        : { type: 'err', text: data.error || 'Delete failed' }
    );
    await loadDashboard();
  }

  async function handleDisconnectAccount(accountId: string) {
    await fetch(`/api/accounts/${accountId}`, { method: 'DELETE' });
    await loadDashboard();
  }

  async function markNotificationsRead() {
    await fetch('/api/notifications', { method: 'PATCH' });
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!adminEmail) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm space-y-5 rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/60"
        >
          <div className="flex flex-col items-center text-center">
            <img
              src="/logo.jpg"
              alt="PostPilot"
              className="h-28 w-auto object-contain mix-blend-multiply"
            />
            <p className="mt-1 text-xs text-slate-500">Sign in to your workspace</p>
          </div>

          {loginError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {loginError}
            </div>
          )}

          <div className="space-y-3">
            <input
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="Admin email"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
            />
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-4 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loggingIn}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {loggingIn && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign In
          </button>
        </form>
      </div>
    );
  }

  const isHealthy = health?.mongodb.connected && health?.cloudinary.configured;
  const connectedYoutube = accounts.find((a) => a.platform === 'youtube');
  const connectedFacebook = accounts.find((a) => a.platform === 'facebook');
  const connectedInstagram = accounts.find((a) => a.platform === 'instagram');
  const connectedLinkedin = accounts.find((a) => a.platform === 'linkedin');
  const connectedTwitter = accounts.find((a) => a.platform === 'twitter');
  const isPlatformConnected = (p: PlatformKey) => accounts.some((a) => a.platform === p);

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      {/* Premium Light Header */}
      <header className="mb-7 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/logo.jpg"
            alt="PostPilot"
            className="h-16 w-auto object-contain mix-blend-multiply sm:h-20"
          />
          <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-sm">
            <span
              className={`h-2 w-2 rounded-full ${isHealthy ? 'bg-emerald-500' : 'bg-amber-500'}`}
            />
            {isHealthy ? 'Ready' : 'Checking'}
          </div>
        </div>

        <div className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowNotifications((v) => !v);
              if (unreadCount > 0) void markNotificationsRead();
            }}
            className="relative rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
            title="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            title="Logout"
          >
            <Power className="h-4 w-4" />
            <span>Logout</span>
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-12 z-40 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-200/70">
              <div className="mb-2.5 flex items-center justify-between text-xs font-semibold text-slate-900">
                <span>Notifications</span>
                <button
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  Close
                </button>
              </div>
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-400">No notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <div key={n._id} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs">
                      <div className="font-semibold text-indigo-700">{n.title}</div>
                      <div className="text-slate-600">{n.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Segmented Pill Tabs */}
      <nav className="mb-6 flex gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1.5">
        {(
          [
            { id: 'publish', label: 'Publish Post' },
            { id: 'history', label: `Posts & History (${videos.length})` },
            { id: 'accounts', label: `Accounts (${accounts.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-900'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {feedback && (
        <div
          className={`mb-6 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium ${feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          )}
          {feedback.text}
        </div>
      )}

      {/* TAB 1: PUBLISH (kept mounted via CSS so tab switching is instant & preserves thumbnails) */}
      <div
        className={
          activeTab === 'publish'
            ? 'grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start'
            : 'hidden'
        }
      >
        <form
          onSubmit={handlePublishVideo}
          className="space-y-6 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-lg shadow-slate-200/50 sm:p-7 lg:col-span-6"
        >
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-800">
                1. Choose Video or Photo
              </label>
              {videoFile && (
                <button
                  type="button"
                  onClick={() => {
                    setVideoFile(null);
                    setThumbnailFile(null);
                    setThumbnailsByRatio({});
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              )}
            </div>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-7 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30">
              <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                <Upload className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-slate-700">
                {videoFile
                  ? `${videoFile.name} (${mediaType === 'image' ? 'Photo' : 'Video'})`
                  : 'Click to select a video (.mp4, .mov) or photo (.jpg, .png)'}
              </span>
              <span className="mt-1 text-xs text-slate-400">
                Automatically compressed & uploaded to Cloudinary
              </span>
              <input
                type="file"
                accept="video/*,image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setVideoFile(file);
                  if (file) {
                    const isImg = file.type.startsWith('image/');
                    setMediaType(isImg ? 'image' : 'video');
                    if (isImg) {
                      setSelectedPlatforms((prev) => ({ ...prev, youtube: false }));
                    }
                  }
                }}
                className="hidden"
              />
            </label>
            {videoPreviewUrl &&
              (mediaType === 'image' ? (
                <img
                  src={videoPreviewUrl}
                  alt="Preview"
                  className="mt-3 max-h-60 w-full rounded-2xl border border-slate-200 bg-slate-100 object-contain"
                />
              ) : (
                <video
                  src={videoPreviewUrl}
                  controls
                  className="mt-3 max-h-60 w-full rounded-2xl border border-slate-200 bg-black"
                />
              ))}
          </div>

          <ThumbnailGenerator
            mediaType={mediaType}
            mediaPreviewUrl={videoPreviewUrl}
            defaultHeadline={videoTitle}
            defaultSubheadline={commonDescription}
            aspectRatio={aspectRatio}
            onAspectRatioChange={setAspectRatio}
            channelRatios={channelRatios}
            onChannelRatioChange={(ch, ratio) =>
              setChannelRatios((prev) => ({ ...prev, [ch]: ratio }))
            }
            onSelectThumbnail={(filesByRatio, primaryFile) => {
              setThumbnailsByRatio(filesByRatio);
              setThumbnailFile(primaryFile);
            }}
          />

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-800">
                2. Title & Caption
              </label>
              <button
                type="button"
                disabled={generatingMeta || !videoFile}
                onClick={() => void handleAutoGenerateMetadata()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
              >
                {generatingMeta && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                ✨ Auto-Generate Title & Caption
              </button>
            </div>
            <input
              type="text"
              required
              value={videoTitle}
              onChange={(e) => setVideoTitle(e.target.value)}
              placeholder="Video title"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
            />
            <textarea
              rows={3}
              value={commonDescription}
              onChange={(e) => setCommonDescription(e.target.value)}
              placeholder="Write a description or caption..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
            />
          </div>

          <div>
            <label className="mb-2.5 block text-sm font-semibold text-slate-800">
              3. Where to Publish
            </label>
            <div className="flex flex-wrap gap-2.5">
              {(['youtube', 'facebook', 'instagram', 'linkedin', 'twitter'] as PlatformKey[]).map(
                (p) => {
                  const active = selectedPlatforms[p];
                  const connected = isPlatformConnected(p);
                  const disabledForPhoto = mediaType === 'image' && p === 'youtube';
                  return (
                    <button
                      key={p}
                      type="button"
                      disabled={disabledForPhoto}
                      onClick={() =>
                        setSelectedPlatforms((prev) => ({ ...prev, [p]: !prev[p] }))
                      }
                      className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium capitalize transition ${disabledForPhoto
                          ? 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300'
                          : active
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-700 shadow-sm'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                        }`}
                    >
                      <PlatformIcon platform={p} className="h-4 w-4" />
                      <span>
                        {active && !disabledForPhoto ? '✓ ' : ''}
                        {p === 'twitter' ? 'Twitter (X)' : p}
                      </span>
                      {disabledForPhoto ? (
                        <span className="text-[10px] text-slate-400">Video only</span>
                      ) : (
                        connected && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Connected
                          </span>
                        )
                      )}
                    </button>
                  );
                }
              )}
            </div>
            {(Object.keys(selectedPlatforms) as PlatformKey[]).some(
              (p) => selectedPlatforms[p] && accounts.filter((a) => a.platform === p).length > 1
            ) && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {(Object.keys(selectedPlatforms) as PlatformKey[])
                    .filter((p) => selectedPlatforms[p] && accounts.filter((a) => a.platform === p).length > 1)
                    .map((p) => {
                      const list = accounts.filter((a) => a.platform === p);
                      return (
                        <div key={p} className="text-xs">
                          <span className="mb-1 block font-medium capitalize text-slate-600">
                            Choose {p} account
                          </span>
                          <select
                            value={selectedAccountIds[p] || list[0]?._id || ''}
                            onChange={(e) =>
                              setSelectedAccountIds((prev) => ({ ...prev, [p]: e.target.value }))
                            }
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                          >
                            {list.map((a) => (
                              <option key={a._id} value={a._id}>
                                {a.accountName}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                </div>
              )}

            {selectedPlatforms.instagram && (
              <div className="mt-3 rounded-2xl border border-pink-100 bg-pink-50/50 p-3.5 text-xs">
                <label className="flex flex-col gap-1.5">
                  <span className="font-semibold text-slate-800">
                    Tag People on Instagram (optional)
                  </span>
                  <input
                    type="text"
                    value={instagramTags}
                    onChange={(e) => setInstagramTags(e.target.value)}
                    placeholder="@username1, @username2 (Photos: user tag + mention · Reels: collaborator invite + mention)"
                    className="w-full rounded-xl border border-pink-200 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-pink-400 focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              Optional settings (privacy, tags, hashtags, thumbnail)
            </button>

            {showAdvanced && (
              <div className="mt-3 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="mb-1 block font-medium text-slate-600">YouTube Privacy</span>
                  <select
                    value={youtubePrivacy}
                    onChange={(e) =>
                      setYoutubePrivacy(e.target.value as 'public' | 'unlisted' | 'private')
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  >
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </select>
                </div>
                <div>
                  <span className="mb-1 block font-medium text-slate-600">YouTube Category</span>
                  <select
                    value={youtubeCategory}
                    onChange={(e) => setYoutubeCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  >
                    {YOUTUBE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="mb-1 block font-medium text-slate-600">
                    YouTube Tags (comma separated)
                  </span>
                  <input
                    type="text"
                    value={youtubeTags}
                    onChange={(e) => setYoutubeTags(e.target.value)}
                    placeholder="tech, tutorial"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <span className="mb-1 block font-medium text-slate-600">
                    Social Hashtags
                  </span>
                  <input
                    type="text"
                    value={socialHashtags}
                    onChange={(e) => setSocialHashtags(e.target.value)}
                    placeholder="#launch #video"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <span className="mb-1 block font-medium text-slate-600">
                    Custom Thumbnail (optional)
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setThumbnailFile(e.target.files?.[0] ?? null)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-slate-600"
                  />
                </div>
              </div>
            )}
          </div>

          {uploadProgress !== null && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-slate-600">
                <span>{uploadStage}</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Publish Time: Now or Schedule */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-800">4. When to Publish</span>
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPublishMode('now')}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    publishMode === 'now'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Publish Now
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPublishMode('schedule');
                    if (!scheduleDateTime) {
                      const d = new Date(Date.now() + 60 * 60 * 1000);
                      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
                        2,
                        '0'
                      )}-${String(d.getDate()).padStart(2, '0')}`;
                      const hm = `${String(d.getHours()).padStart(2, '0')}:${String(
                        d.getMinutes()
                      ).padStart(2, '0')}`;
                      setScheduleDateTime(`${ymd}T${hm}`);
                    }
                  }}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    publishMode === 'schedule'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Schedule for Later
                </button>
              </div>
            </div>

            {publishMode === 'schedule' && (() => {
              const [datePart, timePart] = (scheduleDateTime || '').split('T');
              const applyDate = (nextDate: string) =>
                setScheduleDateTime(`${nextDate}T${timePart || '09:00'}`);
              const applyTime = (nextTime: string) => {
                const today = new Date();
                const fallbackDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
                  2,
                  '0'
                )}-${String(today.getDate()).padStart(2, '0')}`;
                setScheduleDateTime(`${datePart || fallbackDate}T${nextTime}`);
              };
              const setPreset = (target: Date) => {
                const ymd = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(
                  2,
                  '0'
                )}-${String(target.getDate()).padStart(2, '0')}`;
                const hm = `${String(target.getHours()).padStart(2, '0')}:${String(
                  target.getMinutes()
                ).padStart(2, '0')}`;
                setScheduleDateTime(`${ymd}T${hm}`);
              };

              return (
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-semibold text-slate-600">Publish Date</span>
                      <input
                        type="date"
                        required
                        value={datePart || ''}
                        onChange={(e) => applyDate(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span className="font-semibold text-slate-600">Publish Time</span>
                      <input
                        type="time"
                        required
                        value={timePart || ''}
                        onChange={(e) => applyTime(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-medium text-slate-500">Quick time:</span>
                    <button
                      type="button"
                      onClick={() => setPreset(new Date(Date.now() + 30 * 60 * 1000))}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      In 30 min
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreset(new Date(Date.now() + 60 * 60 * 1000))}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      In 1 hour
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreset(new Date(Date.now() + 3 * 60 * 60 * 1000))}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      In 3 hours
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tmr = new Date();
                        tmr.setDate(tmr.getDate() + 1);
                        tmr.setHours(9, 0, 0, 0);
                        setPreset(tmr);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Tomorrow 9:00 AM
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting
              ? publishMode === 'schedule'
                ? 'Scheduling...'
                : 'Publishing...'
              : publishMode === 'schedule'
              ? 'Upload & Schedule Post'
              : 'Upload & Publish Now'}
          </button>
        </form>

        <div className="lg:sticky lg:top-4 lg:col-span-6 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:pr-1">
          <PlatformPreviews
            title={videoTitle}
            caption={commonDescription}
            mediaType={mediaType}
            mediaPreviewUrl={videoPreviewUrl}
            thumbnailsByRatio={thumbnailsByRatio}
            fallbackThumbnailFile={thumbnailFile}
            channelRatios={channelRatios}
            selectedPlatforms={selectedPlatforms}
          />
        </div>
      </div>

      {/* TAB 2: VIDEOS & HISTORY */}
      {activeTab === 'history' && (() => {
        const q = historySearch.trim().toLowerCase();
        const filteredVideos = videos.filter((video) => {
          if (!matchesDateFilter(video.createdAt, dateFilter, customDate)) return false;
          if (q && !video.title.toLowerCase().includes(q)) return false;
          const vTasks = tasksByVideoId.get(video._id) ?? [];
          if (platformFilter !== 'all') {
            const hasPlatform = vTasks.some((t) => t.platform === platformFilter);
            if (!hasPlatform) return false;
          }
          if (statusFilter !== 'all') {
            const matchesStatus = vTasks.some((t) => {
              if (platformFilter !== 'all' && t.platform !== platformFilter) return false;
              return statusFilter === 'processing'
                ? t.status === 'pending' || t.status === 'processing'
                : t.status === statusFilter;
            });
            if (!matchesStatus) return false;
          }
          return true;
        });

        const totalPages = Math.max(1, Math.ceil(filteredVideos.length / pageSize));
        const currentPage = Math.min(historyPage, totalPages);
        const startIdx = (currentPage - 1) * pageSize;
        const paginatedVideos = filteredVideos.slice(startIdx, startIdx + pageSize);

        return (
          <div className="space-y-4">
            <HistoryAnalyticsReport
              videos={videos}
              tasks={tasks}
              dateFilter={dateFilter}
              onDateFilterChange={setDateFilter}
              customDate={customDate}
              onCustomDateChange={setCustomDate}
              platformFilter={platformFilter}
              onPlatformFilterChange={setPlatformFilter}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              searchQuery={historySearch}
              onSearchQueryChange={setHistorySearch}
              filteredVideos={filteredVideos}
            />
            {filteredVideos.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
                {videos.length === 0 ? 'No videos uploaded yet.' : 'No posts match the selected filter.'}
              </div>
            ) : (
              paginatedVideos.map((video) => {
                const videoTasks = tasksByVideoId.get(video._id) ?? [];
                return (
                  <div
                    key={video._id}
                    className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-slate-900">{video.title}</h3>
                        <p className="text-xs text-slate-500">
                          Uploaded {new Date(video.createdAt).toLocaleString()} · Storage:{' '}
                          <span className="font-semibold text-slate-700">{video.storageStatus}</span>
                        </p>
                      </div>
                      {video.storageStatus === 'stored' && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteVideo(video._id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete from Cloudinary
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {videoTasks.map((t) => (
                        <div
                          key={t._id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <PlatformIcon platform={t.platform} className="h-4 w-4" />
                            <span className="font-semibold capitalize text-slate-900">
                              {t.platform === 'twitter' ? 'Twitter (X)' : t.platform}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-semibold ${
                                t.status === 'published'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : t.status === 'failed'
                                  ? 'bg-rose-100 text-rose-700'
                                  : t.status === 'scheduled'
                                  ? 'bg-indigo-100 text-indigo-700'
                                  : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              {t.status}
                            </span>
                            {t.status === 'scheduled' && t.scheduledAt && (
                              <span className="text-slate-500">
                                Scheduled: {new Date(t.scheduledAt).toLocaleString()}
                              </span>
                            )}
                            {t.lastError && <span className="text-rose-600">{t.lastError}</span>}
                          </div>

                          <div className="flex items-center gap-2">
                            {t.publishedUrl && (
                              <a
                                href={t.publishedUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                              >
                                Open Post <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            {(t.status === 'failed' || t.status === 'scheduled') && (
                              <button
                                type="button"
                                onClick={() => void handleRetry(t._id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-200"
                              >
                                <RotateCcw className="h-3 w-3" />{' '}
                                {t.status === 'scheduled' ? 'Publish Now' : 'Retry'}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}

            {filteredVideos.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-xs shadow-sm">
                <div className="flex items-center gap-3 text-slate-600">
                  <span>
                    Showing{' '}
                    <span className="font-semibold text-slate-900">
                      {startIdx + 1}–{Math.min(startIdx + pageSize, filteredVideos.length)}
                    </span>{' '}
                    of <span className="font-semibold text-slate-900">{filteredVideos.length}</span>{' '}
                    posts
                  </span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-semibold text-slate-700"
                  >
                    <option value={10}>10 / page</option>
                    <option value={20}>20 / page</option>
                    <option value={50}>50 / page</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter(
                      (p) =>
                        p === 1 ||
                        p === totalPages ||
                        Math.abs(p - currentPage) <= 1
                    )
                    .map((p, idx, arr) => (
                      <span key={p} className="inline-flex items-center gap-1.5">
                        {idx > 0 && arr[idx - 1] !== p - 1 && (
                          <span className="px-1 text-slate-400">…</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setHistoryPage(p)}
                          className={`min-w-[32px] rounded-xl px-2.5 py-1.5 font-semibold transition ${p === currentPage
                              ? 'bg-indigo-600 text-white shadow-sm'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                          {p}
                        </button>
                      </span>
                    ))}
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setHistoryPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 3: ACCOUNTS */}
      {activeTab === 'accounts' && (
        <div className="space-y-5 rounded-3xl border border-slate-200/90 bg-white p-7 shadow-lg shadow-slate-200/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Link2 className="h-5 w-5 text-indigo-600" />
              <h2 className="font-semibold text-slate-900">Connected Accounts</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="/api/auth/youtube"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${connectedYoutube
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-rose-600 text-white shadow-sm hover:bg-rose-700'
                  }`}
              >
                {connectedYoutube ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> YouTube Connected (+ Add)
                  </>
                ) : (
                  '+ Connect YouTube'
                )}
              </a>

              <a
                href="/api/auth/meta?target=facebook"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${connectedFacebook
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-blue-600 text-white shadow-sm hover:bg-blue-700'
                  }`}
              >
                {connectedFacebook ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Facebook Connected (+ Add)
                  </>
                ) : (
                  '+ Connect Facebook'
                )}
              </a>

              <a
                href="/api/auth/meta?target=instagram"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${connectedInstagram
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-pink-600 text-white shadow-sm hover:bg-pink-700'
                  }`}
              >
                {connectedInstagram ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Instagram Connected (+ Add)
                  </>
                ) : (
                  '+ Connect Instagram'
                )}
              </a>

              <a
                href="/api/auth/linkedin"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${connectedLinkedin
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-blue-700 text-white shadow-sm hover:bg-blue-800'
                  }`}
              >
                {connectedLinkedin ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> LinkedIn Connected (+ Add)
                  </>
                ) : (
                  '+ Connect LinkedIn'
                )}
              </a>

              <a
                href="/api/auth/twitter"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${connectedTwitter
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-slate-900 text-white shadow-sm hover:bg-slate-800'
                  }`}
              >
                {connectedTwitter ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Twitter (X) Connected (+ Add)
                  </>
                ) : (
                  '+ Connect Twitter (X)'
                )}
              </a>
            </div>
          </div>

          {accounts.length === 0 ? (
            <p className="text-sm text-slate-500">
              No accounts connected yet. Click a button above to connect your social accounts.
            </p>
          ) : (
            <div className="space-y-2.5">
              {accounts.map((acc) => (
                <div
                  key={acc._id}
                  className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-3 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <PlatformIcon platform={acc.platform} className="h-5 w-5" />
                    <span className="font-semibold capitalize text-slate-900">
                      {acc.platform === 'twitter' ? 'Twitter (X)' : acc.platform}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-700">{acc.accountName}</span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      Connected
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDisconnectAccount(acc._id)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    Disconnect
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
