'use client';

import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { PlatformIcon } from './PlatformIcon';

export type DateFilterOption = 'today' | 'yesterday' | '7d' | 'month' | 'all' | 'custom';
export type PlatformFilterOption = 'all' | 'youtube' | 'facebook' | 'instagram' | 'linkedin' | 'twitter';
export type StatusFilterOption = 'all' | 'published' | 'scheduled' | 'failed' | 'processing';

export interface ReportVideoItem {
  _id: string;
  title: string;
  mediaType?: 'video' | 'image';
  storageStatus: string;
  createdAt: string;
}

export interface ReportTaskItem {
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

interface HistoryAnalyticsReportProps {
  videos: ReportVideoItem[];
  tasks: ReportTaskItem[];
  dateFilter: DateFilterOption;
  onDateFilterChange: (v: DateFilterOption) => void;
  customDate: string;
  onCustomDateChange: (v: string) => void;
  platformFilter: PlatformFilterOption;
  onPlatformFilterChange: (v: PlatformFilterOption) => void;
  statusFilter: StatusFilterOption;
  onStatusFilterChange: (v: StatusFilterOption) => void;
  searchQuery: string;
  onSearchQueryChange: (v: string) => void;
  filteredVideos: ReportVideoItem[];
}

export function matchesDateFilter(
  isoDate: string,
  dateFilter: DateFilterOption,
  customDate: string
): boolean {
  if (dateFilter === 'all') return true;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return false;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (dateFilter === 'today') {
    return d >= startOfToday;
  }
  if (dateFilter === 'yesterday') {
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);
    return d >= startOfYesterday && d < startOfToday;
  }
  if (dateFilter === '7d') {
    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    return d >= sevenDaysAgo;
  }
  if (dateFilter === 'month') {
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    return d >= startOfMonth;
  }
  if (dateFilter === 'custom' && customDate) {
    const localYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    return localYmd === customDate;
  }
  return true;
}

function getDateRangeLabel(dateFilter: DateFilterOption, customDate: string): string {
  switch (dateFilter) {
    case 'today':
      return `Today (${new Date().toLocaleDateString()})`;
    case 'yesterday':
      return 'Yesterday';
    case '7d':
      return 'Last 7 Days';
    case 'month':
      return 'This Month';
    case 'custom':
      return customDate || 'Custom Date';
    default:
      return 'All Time';
  }
}

export function HistoryAnalyticsReport({
  videos,
  tasks,
  dateFilter,
  onDateFilterChange,
  customDate,
  onCustomDateChange,
  platformFilter,
  onPlatformFilterChange,
  statusFilter,
  onStatusFilterChange,
  searchQuery,
  onSearchQueryChange,
  filteredVideos,
}: HistoryAnalyticsReportProps) {
  // Compute counts for the selected date range (ignoring platform pill so all channel cards stay informative)
  const dateMatchedVideoIds = new Set(
    videos
      .filter((v) => matchesDateFilter(v.createdAt, dateFilter, customDate))
      .map((v) => v._id)
  );
  const dateTasks = tasks.filter((t) => dateMatchedVideoIds.has(t.videoId));

  const publishedCount = (p: ReportTaskItem['platform']) =>
    dateTasks.filter((t) => t.platform === p && t.status === 'published').length;

  const totalRangePosts = dateMatchedVideoIds.size;
  const totalPublishedTasks = dateTasks.filter((t) => t.status === 'published').length;
  const totalFailedTasks = dateTasks.filter((t) => t.status === 'failed').length;

  const ytCount = publishedCount('youtube');
  const fbCount = publishedCount('facebook');
  const igCount = publishedCount('instagram');

  function getReportRows() {
    return filteredVideos.flatMap((v) => {
      const vTasks = tasks.filter(
        (t) =>
          t.videoId === v._id &&
          (platformFilter === 'all' || t.platform === platformFilter) &&
          (statusFilter === 'all' ||
            (statusFilter === 'processing'
              ? t.status === 'pending' || t.status === 'processing'
              : t.status === statusFilter))
      );
      return vTasks.map((t) => ({
        date: new Date(v.createdAt).toLocaleString(),
        title: v.title,
        mediaType: v.mediaType ?? 'video',
        platform: t.platform === 'twitter' ? 'Twitter (X)' : t.platform,
        status: t.status,
        url: t.publishedUrl ?? '',
        error: t.lastError ?? '',
      }));
    });
  }

  function handleDownloadCsv() {
    const rows = getReportRows();
    const header = ['Date', 'Title', 'Media Type', 'Platform', 'Status', 'Published URL', 'Error'];
    const escapeCell = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
    const csvBody = [
      header.map(escapeCell).join(','),
      ...rows.map((r) =>
        [r.date, r.title, r.mediaType, r.platform, r.status, r.url, r.error]
          .map(escapeCell)
          .join(',')
      ),
    ].join('\n');

    // UTF-8 BOM so Excel renders Hindi/Devanagari characters properly
    const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postpilot-report-${dateFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handlePrintReport() {
    const rows = getReportRows();
    const rangeLabel = getDateRangeLabel(dateFilter, customDate);
    const win = window.open('', '_blank', 'width=980,height=720');
    if (!win) return;

    const escapeHtml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const rowsHtml = rows
      .map(
        (r) => `
        <tr>
          <td>${escapeHtml(r.date)}</td>
          <td>${escapeHtml(r.title)}</td>
          <td style="text-transform:capitalize">${escapeHtml(r.platform)}</td>
          <td style="text-transform:capitalize;font-weight:600;color:${
            r.status === 'published' ? '#047857' : r.status === 'failed' ? '#be123c' : '#b45309'
          }">${escapeHtml(r.status)}</td>
          <td>${
            r.url
              ? `<a href="${escapeHtml(r.url)}" target="_blank">${escapeHtml(r.url)}</a>`
              : escapeHtml(r.error || '-')
          }</td>
        </tr>`
      )
      .join('');

    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>PostPilot Publishing Report — ${escapeHtml(rangeLabel)}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 32px; color: #0f172a; }
            h1 { margin: 0 0 4px; font-size: 22px; }
            .meta { color: #64748b; font-size: 13px; margin-bottom: 20px; }
            .stats { display: flex; gap: 12px; margin-bottom: 22px; flex-wrap: wrap; }
            .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 18px; min-width: 120px; background: #f8fafc; }
            .card .label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 600; }
            .card .val { font-size: 22px; font-weight: 700; margin-top: 2px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
            th { background: #f1f5f9; font-weight: 600; }
            a { color: #4f46e5; word-break: break-all; }
            @media print { body { padding: 12px; } }
          </style>
        </head>
        <body>
          <h1>PostPilot Publishing Report</h1>
          <div class="meta">Period: <strong>${escapeHtml(rangeLabel)}</strong> · Generated: ${escapeHtml(
            new Date().toLocaleString()
          )}</div>
          <div class="stats">
            <div class="card"><div class="label">Total Uploads</div><div class="val">${totalRangePosts}</div></div>
            <div class="card"><div class="label">YouTube Published</div><div class="val">${ytCount}</div></div>
            <div class="card"><div class="label">Facebook Published</div><div class="val">${fbCount}</div></div>
            <div class="card"><div class="label">Instagram Published</div><div class="val">${igCount}</div></div>
            <div class="card"><div class="label">Failed</div><div class="val">${totalFailedTasks}</div></div>
          </div>
          <table>
            <thead>
              <tr><th>Date & Time</th><th>Title</th><th>Platform</th><th>Status</th><th>Post Link / Note</th></tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="5">No matching records for this filter.</td></tr>'}
            </tbody>
          </table>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  }

  return (
    <div className="space-y-4 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm">
      {/* Top Row: Summary Counters + Report Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Publishing Summary — {getDateRangeLabel(dateFilter, customDate)}
          </h2>
          <p className="text-xs text-slate-500">
            Showing {filteredVideos.length} post(s) · {totalPublishedTasks} published ·{' '}
            {totalFailedTasks} failed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV / Excel
          </button>
          <button
            type="button"
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF Report
          </button>
        </div>
      </div>

      {/* Platform Count Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <button
          type="button"
          onClick={() => onPlatformFilterChange('all')}
          className={`rounded-2xl border p-3 text-left transition ${
            platformFilter === 'all'
              ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20'
              : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
          }`}
        >
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            All Posts
          </span>
          <p className="mt-1 text-2xl font-bold text-slate-900">{totalRangePosts}</p>
        </button>

        <button
          type="button"
          onClick={() => onPlatformFilterChange(platformFilter === 'facebook' ? 'all' : 'facebook')}
          className={`rounded-2xl border p-3 text-left transition ${
            platformFilter === 'facebook'
              ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20'
              : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <PlatformIcon platform="facebook" className="h-3.5 w-3.5" /> Facebook
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{fbCount}</p>
        </button>

        <button
          type="button"
          onClick={() =>
            onPlatformFilterChange(platformFilter === 'instagram' ? 'all' : 'instagram')
          }
          className={`rounded-2xl border p-3 text-left transition ${
            platformFilter === 'instagram'
              ? 'border-pink-500 bg-pink-50/70 ring-2 ring-pink-500/20'
              : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <PlatformIcon platform="instagram" className="h-3.5 w-3.5" /> Instagram
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{igCount}</p>
        </button>

        <button
          type="button"
          onClick={() => onPlatformFilterChange(platformFilter === 'youtube' ? 'all' : 'youtube')}
          className={`rounded-2xl border p-3 text-left transition ${
            platformFilter === 'youtube'
              ? 'border-red-500 bg-red-50/70 ring-2 ring-red-500/20'
              : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <PlatformIcon platform="youtube" className="h-3.5 w-3.5" /> YouTube
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{ytCount}</p>
        </button>

        <button
          type="button"
          onClick={() => onStatusFilterChange(statusFilter === 'failed' ? 'all' : 'failed')}
          className={`rounded-2xl border p-3 text-left transition ${
            statusFilter === 'failed'
              ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20'
              : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
          }`}
        >
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Failed
          </span>
          <p className="mt-1 text-2xl font-bold text-rose-600">{totalFailedTasks}</p>
        </button>
      </div>

      {/* Filter Controls Row */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: '7d', label: 'Last 7 Days' },
              { id: 'month', label: 'This Month' },
              { id: 'all', label: 'All Time' },
            ] as Array<{ id: DateFilterOption; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onDateFilterChange(opt.id)}
              className={`rounded-xl px-3 py-1.5 font-semibold transition ${
                dateFilter === opt.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
          <input
            type="date"
            value={customDate}
            onChange={(e) => {
              onCustomDateChange(e.target.value);
              if (e.target.value) onDateFilterChange('custom');
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700"
          />
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as StatusFilterOption)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700"
          >
            <option value="all">All Status</option>
            <option value="published">Published Only</option>
            <option value="scheduled">Scheduled Only</option>
            <option value="failed">Failed Only</option>
            <option value="processing">Processing</option>
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search title..."
              className="w-44 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
