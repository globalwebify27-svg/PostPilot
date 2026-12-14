'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  Unlink,
  Upload,
} from 'lucide-react';

interface VideoRecord {
  _id: string;
  title: string;
  cloudinaryAssetId: string;
  cloudinaryUrl: string;
  thumbnailUrl?: string;
  storageStatus: 'stored' | 'deleting' | 'deleted' | 'missing';
  deletedAt: string | null;
  createdAt: string;
}

interface PublishingTaskRecord {
  _id: string;
  videoId: string;
  platform: 'youtube' | 'facebook' | 'instagram';
  title: string;
  description: string;
  caption: string;
  status: 'pending' | 'processing' | 'published' | 'failed';
  retryCount: number;
  lastError: string | null;
  publishedUrl: string | null;
  createdAt: string;
}

interface AccountRecord {
  _id: string;
  platform: 'youtube' | 'facebook' | 'instagram';
  accountName: string;
  externalAccountId: string;
  isActive: boolean;
}

interface NotificationRecord {
  _id: string;
  type: string;
  title: string;
  message: string;
  platform?: string;
  read: boolean;
  createdAt: string;
}

interface LogRecord {
  _id: string;
  event: string;
  attempt: number;
  message: string;
  createdAt: string;
}

interface HealthData {
  mongodb: { connected: boolean };
  cloudinary: { configured: boolean };
}

type PlatformKey = 'youtube' | 'facebook' | 'instagram';

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  processing: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  published: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  failed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

const YOUTUBE_CATEGORIES = [
  { id: '22', label: 'People & Blogs' },
  { id: '28', label: 'Science & Technology' },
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
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [tasks, setTasks] = useState<PublishingTaskRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [logsTitle, setLogsTitle] = useState('');
  const [showLogsModal, setShowLogsModal] = useState(false);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [videoTitle, setVideoTitle] = useState('');
  const [cloudinaryUrl, setCloudinaryUrl] = useState('');
  const [cloudinaryAssetId, setCloudinaryAssetId] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);

  const [selectedPlatforms, setSelectedPlatforms] = useState<Record<PlatformKey, boolean>>({
    youtube: true,
    facebook: false,
    instagram: false,
  });
  const [platformConfig, setPlatformConfig] = useState({
    youtube: {
      title: '',
      description: '',
      tags: '',
      categoryId: '22',
      privacyStatus: 'public' as 'public' | 'unlisted' | 'private',
    },
    facebook: { title: '', caption: '', hashtags: '' },
    instagram: { title: '', caption: '', hashtags: '' },
  });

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
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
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
        setLoginError(data.error || 'Login failed');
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
    onProgress?: (pct: number) => void
  ): Promise<{ assetId: string; url: string; durationSeconds?: number; fileSizeBytes?: number }> {
    const sigRes = await fetch(`/api/cloudinary/signature?folder=${encodeURIComponent(folder)}`);
    if (!sigRes.ok) {
      throw new Error('Failed to get Cloudinary upload signature');
    }
    const sig = (await sigRes.json()) as {
      cloudName: string;
      apiKey: string;
      timestamp: number;
      folder: string;
      signature: string;
    };

    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', sig.apiKey);
    formData.append('timestamp', String(sig.timestamp));
    formData.append('signature', sig.signature);
    formData.append('folder', sig.folder);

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
          reject(new Error(`Cloudinary upload failed (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during Cloudinary upload'));
      xhr.send(formData);
    });
  }

  async function handlePublishVideo(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const activePlatforms = (Object.keys(selectedPlatforms) as PlatformKey[]).filter(
      (p) => selectedPlatforms[p]
    );
    if (activePlatforms.length === 0) {
      setFeedback({ type: 'err', text: 'Select at least one social media platform.' });
      return;
    }

    setSubmitting(true);
    setUploadProgress(null);

    try {
      let finalAssetId = cloudinaryAssetId;
      let finalUrl = cloudinaryUrl;
      let durationSeconds: number | undefined;
      let fileSizeBytes: number | undefined;
      let thumbnailUrl: string | undefined;
      let thumbnailAssetId: string | undefined;

      if (videoFile) {
        setUploadProgress(0);
        const uploaded = await uploadDirectToCloudinary(
          videoFile,
          'video',
          'postpilot/videos',
          (pct) => setUploadProgress(pct)
        );
        finalAssetId = uploaded.assetId;
        finalUrl = uploaded.url;
        durationSeconds = uploaded.durationSeconds;
        fileSizeBytes = uploaded.fileSizeBytes;
      }

      if (thumbnailFile) {
        const thumb = await uploadDirectToCloudinary(thumbnailFile, 'image', 'postpilot/thumbnails');
        thumbnailUrl = thumb.url;
        thumbnailAssetId = thumb.assetId;
      }

      const platformsPayload = activePlatforms.map((p) => {
        if (p === 'youtube') {
          return {
            platform: 'youtube' as const,
            title: platformConfig.youtube.title || videoTitle || 'Untitled Video',
            description: platformConfig.youtube.description,
            caption: platformConfig.youtube.description,
            tags: platformConfig.youtube.tags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
            categoryId: platformConfig.youtube.categoryId,
            privacyStatus: platformConfig.youtube.privacyStatus,
            thumbnailUrl,
          };
        }
        const cfg = platformConfig[p];
        return {
          platform: p,
          title: cfg.title || videoTitle || 'Untitled Video',
          description: cfg.caption,
          caption: cfg.caption,
          hashtags: cfg.hashtags
            .split(/[\s,]+/)
            .map((h) => h.trim())
            .filter(Boolean),
        };
      });

      const res = await fetch('/api/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: videoTitle || videoFile?.name || 'Untitled Video',
          originalFilename: videoFile?.name,
          cloudinaryAssetId: finalAssetId,
          cloudinaryUrl: finalUrl,
          thumbnailUrl,
          thumbnailAssetId,
          durationSeconds,
          fileSizeBytes,
          platforms: platformsPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to publish video');
      }

      const succeeded = (data.results ?? []).filter((r: { status: string }) => r.status === 'published').length;
      const failed = (data.results ?? []).filter((r: { status: string }) => r.status === 'failed').length;
      setFeedback({
        type: failed > 0 ? 'err' : 'ok',
        text: `Published to ${succeeded} platform(s)${failed > 0 ? `, ${failed} failed (check table for details)` : ''}.`,
      });
      setVideoTitle('');
      setCloudinaryAssetId('');
      setCloudinaryUrl('');
      setVideoFile(null);
      setThumbnailFile(null);
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to publish video',
      });
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
    }
  }

  async function handleRetry(taskId: string) {
    setFeedback(null);
    const res = await fetch(`/api/tasks/${taskId}/retry`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'err', text: data.error || 'Retry failed' });
    } else {
      setFeedback({ type: 'ok', text: 'Task published successfully on retry.' });
    }
    await loadDashboard();
  }

  async function handleManualDelete(videoId: string) {
    setFeedback(null);
    const res = await fetch(`/api/videos/${videoId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'err', text: data.error || 'Delete failed' });
    } else {
      setFeedback({
        type: 'ok',
        text: `Video deleted from Cloudinary (${data.storageStatus}). Publishing history preserved.`,
      });
      await loadDashboard();
    }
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

  async function openLogs(filter: { videoId?: string; taskId?: string; label: string }) {
    const params = new URLSearchParams();
    if (filter.videoId) params.set('videoId', filter.videoId);
    if (filter.taskId) params.set('taskId', filter.taskId);
    const res = await fetch(`/api/logs?${params.toString()}`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setLogs(data.logs ?? []);
      setLogsTitle(filter.label);
      setShowLogsModal(true);
    }
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!adminEmail) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-sky-500/15 p-2.5 text-sky-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">PostPilot Admin Login</h1>
              <p className="text-xs text-slate-400">Sign in to manage videos & social accounts</p>
            </div>
          </div>

          {loginError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {loginError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Admin Email</label>
            <input
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="admin@postpilot.local"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loggingIn}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {loggingIn && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign In
          </button>
        </form>
      </div>
    );
  }

  const videoMap = new Map(videos.map((v) => [v._id, v]));
  const publishedTasks = tasks.filter((t) => t.status === 'published');
  const failedTasks = tasks.filter((t) => t.status === 'failed');
  const storedVideos = videos.filter((v) => v.storageStatus === 'stored');
  const deletedVideos = videos.filter((v) => v.storageStatus === 'deleted' || v.storageStatus === 'missing');

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-8 flex flex-col gap-4 border-b border-slate-800 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">PostPilot Admin Dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">
            Signed in as {adminEmail} · Next.js + MongoDB Atlas + Cloudinary
          </p>
        </div>

        <div className="relative flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
            <Activity
              className={`h-4 w-4 ${
                health?.mongodb.connected ? 'text-emerald-400' : 'text-amber-400'
              }`}
            />
            <span>
              MongoDB: {health?.mongodb.connected ? 'OK' : 'Down'} | Cloudinary:{' '}
              {health?.cloudinary.configured ? 'Configured' : 'Not Configured'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowNotifications((v) => !v);
              if (unreadCount > 0) void markNotificationsRead();
            }}
            className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Bell className="h-3.5 w-3.5" />
            Alerts
            {unreadCount > 0 && (
              <span className="rounded-full bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-12 z-40 w-80 rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-white">
                <span>Recent Notifications</span>
                <button
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  className="text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500">No notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <div key={n._id} className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-xs">
                      <div className="font-semibold text-sky-300">{n.title}</div>
                      <div className="text-slate-300">{n.message}</div>
                      <div className="mt-1 text-[10px] text-slate-500">
                        {new Date(n.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {feedback && (
        <div
          className={`mb-6 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary Stats */}
      <section className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Published Posts" value={publishedTasks.length} icon={<CheckCircle2 className="h-4 w-4 text-emerald-400" />} />
        <StatCard label="Failed Posts" value={failedTasks.length} icon={<AlertTriangle className="h-4 w-4 text-rose-400" />} />
        <StatCard label="Stored in Cloudinary" value={storedVideos.length} icon={<Clock className="h-4 w-4 text-sky-400" />} />
        <StatCard label="Deleted Videos" value={deletedVideos.length} icon={<Trash2 className="h-4 w-4 text-slate-400" />} />
      </section>

      {/* Connected Social Accounts */}
      <section className="mb-8 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Link2 className="h-5 w-5 text-sky-400" />
            Connected Social Media Accounts (OAuth 2.0)
          </h2>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/auth/youtube"
              className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              + Connect YouTube
            </a>
            <a
              href="/api/auth/meta"
              className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              + Connect Facebook & Instagram
            </a>
          </div>
        </div>

        {accounts.length === 0 ? (
          <p className="text-xs text-slate-400">
            No OAuth accounts connected yet. You can connect via the OAuth buttons above (requires
            client IDs in .env.local) or use fallback credentials in .env.local.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            {accounts.map((acc) => (
              <div
                key={acc._id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
              >
                <div>
                  <div className="font-semibold capitalize text-white">
                    {acc.platform}: {acc.accountName}
                  </div>
                  <div className="text-slate-400">ID: {acc.externalAccountId}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDisconnectAccount(acc._id)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
                >
                  <Unlink className="h-3 w-3" /> Disconnect
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Upload & Publish Video Form */}
      <section className="mb-8 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white">
          <Upload className="h-5 w-5 text-sky-400" />
          Upload & Publish Video
        </h2>
        <form onSubmit={handlePublishVideo} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Video Title</label>
              <input
                type="text"
                required
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="Product Launch Teaser"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Video File (Cloudinary)
              </label>
              <input
                type="file"
                accept="video/*"
                onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-300"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Custom Thumbnail (Optional)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setThumbnailFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-300"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Asset ID</label>
                <input
                  type="text"
                  value={cloudinaryAssetId}
                  onChange={(e) => setCloudinaryAssetId(e.target.value)}
                  disabled={Boolean(videoFile)}
                  placeholder="postpilot/..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Video URL</label>
                <input
                  type="url"
                  value={cloudinaryUrl}
                  onChange={(e) => setCloudinaryUrl(e.target.value)}
                  disabled={Boolean(videoFile)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
                />
              </div>
            </div>
          </div>

          {videoPreviewUrl && (
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
              <div className="mb-2 text-xs font-medium text-slate-300">Video Preview</div>
              <video src={videoPreviewUrl} controls className="max-h-56 rounded-lg" />
            </div>
          )}

          {uploadProgress !== null && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-300">
                <span>Uploading to Cloudinary...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-sky-500 transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            {/* YouTube Card */}
            <div
              className={`rounded-lg border p-4 transition ${
                selectedPlatforms.youtube
                  ? 'border-sky-500/50 bg-slate-950/90'
                  : 'border-slate-800 bg-slate-950/40 opacity-65'
              }`}
            >
              <label className="mb-3 flex cursor-pointer items-center gap-2 font-medium text-white">
                <input
                  type="checkbox"
                  checked={selectedPlatforms.youtube}
                  onChange={(e) =>
                    setSelectedPlatforms((prev) => ({ ...prev, youtube: e.target.checked }))
                  }
                  className="h-4 w-4 accent-sky-500"
                />
                YouTube
              </label>
              {selectedPlatforms.youtube && (
                <div className="space-y-2 text-xs">
                  <input
                    type="text"
                    placeholder="YouTube title (defaults to video title)"
                    value={platformConfig.youtube.title}
                    onChange={(e) =>
                      setPlatformConfig((prev) => ({
                        ...prev,
                        youtube: { ...prev.youtube, title: e.target.value },
                      }))
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                  />
                  <textarea
                    rows={2}
                    placeholder="YouTube description"
                    value={platformConfig.youtube.description}
                    onChange={(e) =>
                      setPlatformConfig((prev) => ({
                        ...prev,
                        youtube: { ...prev.youtube, description: e.target.value },
                      }))
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                  />
                  <input
                    type="text"
                    placeholder="Tags (comma separated, e.g. tech, tutorial)"
                    value={platformConfig.youtube.tags}
                    onChange={(e) =>
                      setPlatformConfig((prev) => ({
                        ...prev,
                        youtube: { ...prev.youtube, tags: e.target.value },
                      }))
                    }
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={platformConfig.youtube.categoryId}
                      onChange={(e) =>
                        setPlatformConfig((prev) => ({
                          ...prev,
                          youtube: { ...prev.youtube, categoryId: e.target.value },
                        }))
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                    >
                      {YOUTUBE_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={platformConfig.youtube.privacyStatus}
                      onChange={(e) =>
                        setPlatformConfig((prev) => ({
                          ...prev,
                          youtube: {
                            ...prev.youtube,
                            privacyStatus: e.target.value as 'public' | 'unlisted' | 'private',
                          },
                        }))
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                    >
                      <option value="public">Public</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="private">Private</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Facebook & Instagram Cards */}
            {(['facebook', 'instagram'] as const).map((platform) => {
              const active = selectedPlatforms[platform];
              return (
                <div
                  key={platform}
                  className={`rounded-lg border p-4 transition ${
                    active
                      ? 'border-sky-500/50 bg-slate-950/90'
                      : 'border-slate-800 bg-slate-950/40 opacity-65'
                  }`}
                >
                  <label className="mb-3 flex cursor-pointer items-center gap-2 font-medium capitalize text-white">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(e) =>
                        setSelectedPlatforms((prev) => ({ ...prev, [platform]: e.target.checked }))
                      }
                      className="h-4 w-4 accent-sky-500"
                    />
                    {platform}
                  </label>
                  {active && (
                    <div className="space-y-2 text-xs">
                      <input
                        type="text"
                        placeholder="Title (defaults to video title)"
                        value={platformConfig[platform].title}
                        onChange={(e) =>
                          setPlatformConfig((prev) => ({
                            ...prev,
                            [platform]: { ...prev[platform], title: e.target.value },
                          }))
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                      />
                      <textarea
                        rows={2}
                        placeholder="Caption / Description"
                        value={platformConfig[platform].caption}
                        onChange={(e) =>
                          setPlatformConfig((prev) => ({
                            ...prev,
                            [platform]: { ...prev[platform], caption: e.target.value },
                          }))
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                      />
                      <input
                        type="text"
                        placeholder="Hashtags (e.g. #launch #video)"
                        value={platformConfig[platform].hashtags}
                        onChange={(e) =>
                          setPlatformConfig((prev) => ({
                            ...prev,
                            [platform]: { ...prev[platform], hashtags: e.target.value },
                          }))
                        }
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Upload & Publish Now
          </button>
        </form>
      </section>

      {/* Publishing History Table */}
      <section className="mb-8 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Publishing History</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="py-3 pr-4">Video</th>
                <th className="py-3 pr-4">Platform</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 pr-4">Attempts / Error</th>
                <th className="py-3 pr-4">Published URL</th>
                <th className="py-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No publishing tasks yet.
                  </td>
                </tr>
              ) : (
                tasks.map((task) => {
                  const video = videoMap.get(task.videoId);
                  return (
                    <tr key={task._id} className="hover:bg-slate-800/30">
                      <td className="py-3 pr-4 font-medium text-white">
                        {video?.title ?? task.title}
                        <div className="text-xs text-slate-400">
                          Storage: {video?.storageStatus ?? 'unknown'}
                        </div>
                      </td>
                      <td className="py-3 pr-4 capitalize text-slate-200">{task.platform}</td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            STATUS_BADGE[task.status] ?? STATUS_BADGE.pending
                          }`}
                        >
                          {task.status}
                        </span>
                      </td>
                      <td className="max-w-xs py-3 pr-4 text-xs text-slate-300">
                        <div>Attempts: {task.retryCount}</div>
                        {task.lastError && (
                          <div className="truncate text-rose-400" title={task.lastError}>
                            {task.lastError}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {task.publishedUrl ? (
                          <a
                            href={task.publishedUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                          >
                            View Post <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {task.status === 'failed' && (
                            <button
                              type="button"
                              onClick={() => void handleRetry(task._id)}
                              className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-300 hover:bg-amber-500/20"
                            >
                              <RotateCcw className="h-3 w-3" /> Retry
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void openLogs({
                                taskId: task._id,
                                label: `Logs for ${task.platform} (${task.title})`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-300 hover:bg-slate-700"
                          >
                            <FileText className="h-3 w-3" /> Logs
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Stored Videos & Delete Button */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <h2 className="mb-4 text-lg font-semibold text-white">Stored Videos (Cloudinary)</h2>
        <div className="space-y-3">
          {videos.length === 0 ? (
            <p className="text-sm text-slate-500">No videos uploaded yet.</p>
          ) : (
            videos.map((v) => (
              <div
                key={v._id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 p-3"
              >
                <div>
                  <div className="font-medium text-white">{v.title}</div>
                  <div className="text-xs text-slate-400">
                    Asset: {v.cloudinaryAssetId} · Status:{' '}
                    <span className="font-semibold text-slate-200">{v.storageStatus}</span>
                    {v.deletedAt && ` · Deleted: ${new Date(v.deletedAt).toLocaleString()}`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openLogs({ videoId: v._id, label: `Logs for ${v.title}` })}
                    className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
                  >
                    Logs
                  </button>
                  {v.storageStatus === 'stored' && (
                    <button
                      type="button"
                      onClick={() => void handleManualDelete(v._id)}
                      className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete Video
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Execution Logs Modal */}
      {showLogsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[80vh] w-full max-w-3xl overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <h3 className="font-semibold text-white">{logsTitle}</h3>
              <button
                type="button"
                onClick={() => setShowLogsModal(false)}
                className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="max-h-[65vh] space-y-2 overflow-y-auto p-5">
              {logs.length === 0 ? (
                <p className="text-sm text-slate-500">No execution logs found.</p>
              ) : (
                logs.map((log) => (
                  <div
                    key={log._id}
                    className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs"
                  >
                    <div className="mb-1 flex items-center justify-between text-slate-400">
                      <span className="font-semibold uppercase text-sky-400">
                        {log.event} (attempt {log.attempt})
                      </span>
                      <span>{new Date(log.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="text-slate-200">{log.message}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>{label}</span>
        {icon}
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
    </div>
  );
}
