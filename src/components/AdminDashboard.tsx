import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Bot,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Film,
  Link2,
  LogOut,
  Megaphone,
  Play,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Shield,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { AdminDashboardData, AdminVideo } from '../types';
import { VideoThumbnail } from './VideoThumbnail';

interface AdminDashboardProps {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onNavigate: (path: string) => void;
}

type AdminTab = 'overview' | 'videos' | 'settings' | 'users' | 'guide';

const PRESET_THUMBNAILS = [
  {
    label: 'সিনেমা স্টুডিও থাম্বনেইল',
    url: '/src/assets/images/thumb_cinema_stream_1797443388639.jpg',
  },
  {
    label: 'টেক টিউটোরিয়াল থাম্বনেইল',
    url: '/src/assets/images/thumb_tech_tutorial_1797443388905.jpg',
  },
  {
    label: 'নাইট সিটি ফিল্ম থাম্বনেইল',
    url: '/src/assets/images/thumb_creative_film_1797443388896.jpg',
  },
];

export function AdminDashboard({
  adminToken,
  onSetAdminToken,
  onNavigate,
}: AdminDashboardProps) {
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [envOverride, setEnvOverride] = useState(false);
  const [adminUser, setAdminUser] = useState<{ username: string; displayName: string } | null>(null);

  // Auth form states
  const [authUsername, setAuthUsername] = useState('admin');
  const [authDisplayName, setAuthDisplayName] = useState('প্রধান অ্যাডমিন');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // Dashboard state
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashError, setDashError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Add / Edit Video modal state
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [editingVideo, setEditingVideo] = useState<AdminVideo | null>(null);
  const [uploadMode, setUploadMode] = useState<'file_id' | 'file_upload'>('file_id');
  const [vTitle, setVTitle] = useState('');
  const [vSubtitle, setVSubtitle] = useState('');
  const [vDescription, setVDescription] = useState('');
  const [vFileId, setVFileId] = useState('');
  const [vThumb, setVThumb] = useState(PRESET_THUMBNAILS[0].url);
  const [vDuration, setVDuration] = useState('0');
  const [vFile, setVFile] = useState<File | null>(null);
  const [savingVideo, setSavingVideo] = useState(false);

  // Ad & Countdown Settings state
  const [ad1Name, setAd1Name] = useState('Adsterra');
  const [ad1Id, setAd1Id] = useState('32894147');
  const [ad1Url, setAd1Url] = useState('');
  const [ad1ScriptUrl, setAd1ScriptUrl] = useState('');
  const [ad1Enabled, setAd1Enabled] = useState(true);

  const [ad2Name, setAd2Name] = useState('Theadbid');
  const [ad2Id, setAd2Id] = useState('');
  const [ad2Url, setAd2Url] = useState('');
  const [ad2ScriptUrl, setAd2ScriptUrl] = useState('');
  const [ad2Enabled, setAd2Enabled] = useState(true);

  const [countdownSeconds, setCountdownSeconds] = useState('20');
  const [unlockSteps, setUnlockSteps] = useState('5');
  const [privateGroupId, setPrivateGroupId] = useState('');
  const [extraAdUrls, setExtraAdUrls] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Test Link generator state
  const [testVideoId, setTestVideoId] = useState('');
  const [testTgId, setTestTgId] = useState('');
  const [generatedLink, setGeneratedLink] = useState('');

  // Broadcast state
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 4000);
  };

  const fetchAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
      const res = await fetch('/api/admin/auth/status', { headers });
      const data = await res.json();
      setAuthConfigured(Boolean(data.configured));
      setEnvOverride(Boolean(data.envOverride));
      if (data.authenticated && data.admin) {
        setAdminUser(data.admin);
      } else if (!data.authenticated && adminToken) {
        onSetAdminToken(null);
      }
    } catch {
      setAuthError('অ্যাডমিন স্ট্যাটাস লোড করা যায়নি।');
    } finally {
      setAuthStatusLoading(false);
    }
  }, [adminToken, onSetAdminToken]);

  const fetchDashboard = useCallback(async () => {
    if (!adminToken) return;
    setLoadingDash(true);
    setDashError('');
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        onSetAdminToken(null);
        return;
      }
      const data = (await res.json()) as AdminDashboardData;
      setDashboard(data);

      // Sync settings form
      const s = data.adSettings;
      setAd1Name(s.ad1_name);
      setAd1Id(s.ad1_id);
      setAd1Url(s.ad1_url);
      setAd1ScriptUrl(s.ad1_script_url);
      setAd1Enabled(s.ad1_enabled === 1);
      setAd2Name(s.ad2_name);
      setAd2Id(s.ad2_id);
      setAd2Url(s.ad2_url);
      setAd2ScriptUrl(s.ad2_script_url);
      setAd2Enabled(s.ad2_enabled === 1);
      setCountdownSeconds(String(s.countdown_seconds));
      setUnlockSteps(String(s.unlock_steps));
      setPrivateGroupId(s.private_group_id || '');
      setExtraAdUrls(s.extra_ad_urls || '');

      if (data.videos.length > 0 && !testVideoId) {
        setTestVideoId(String(data.videos[0].id));
      }
    } catch {
      setDashError('ড্যাশবোর্ড ডেটা লোড করতে সমস্যা হয়েছে।');
    } finally {
      setLoadingDash(false);
    }
  }, [adminToken, onSetAdminToken, testVideoId]);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    if (adminToken) {
      fetchDashboard();
    }
  }, [adminToken, fetchDashboard]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      const endpoint = authConfigured ? '/api/admin/auth/login' : '/api/admin/auth/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: authUsername.trim(),
          displayName: authDisplayName.trim(),
          password: authPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'লগইন ব্যর্থ হয়েছে।');
        return;
      }
      setAuthPassword('');
      setAdminUser(data.admin);
      onSetAdminToken(data.token);
      setAuthConfigured(true);
    } catch {
      setAuthError('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setAuthBusy(false);
    }
  };

  const openCreateModal = () => {
    setEditingVideo(null);
    setUploadMode('file_id');
    setVTitle('');
    setVSubtitle('');
    setVDescription('');
    setVFileId('');
    setVThumb(PRESET_THUMBNAILS[0].url);
    setVDuration('0');
    setVFile(null);
    setShowVideoModal(true);
  };

  const openEditModal = (video: AdminVideo) => {
    setEditingVideo(video);
    setUploadMode('file_id');
    setVTitle(video.title);
    setVSubtitle(video.subtitle);
    setVDescription(video.description);
    setVFileId(video.file_id);
    setVThumb(video.thumbnail_url);
    setVDuration(String(video.duration_seconds || 0));
    setVFile(null);
    setShowVideoModal(true);
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingVideo) return;
    setSavingVideo(true);
    setDashError('');
    try {
      let res: Response;
      if (!editingVideo && uploadMode === 'file_upload') {
        if (!vFile) {
          setDashError('অনুগ্রহ করে একটি ভিডিও ফাইল নির্বাচন করুন।');
          setSavingVideo(false);
          return;
        }
        const formData = new FormData();
        formData.append('videoFile', vFile);
        formData.append('title', vTitle.trim());
        formData.append('subtitle', vSubtitle.trim());
        formData.append('description', vDescription.trim());
        formData.append('thumbnailUrl', vThumb.trim());
        formData.append('durationSeconds', vDuration);
        res = await fetch('/api/admin/videos/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: formData,
        });
      } else {
        const url = editingVideo ? `/api/admin/videos/${editingVideo.id}` : '/api/admin/videos';
        const method = editingVideo ? 'PUT' : 'POST';
        res = await fetch(url, {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            title: vTitle.trim(),
            subtitle: vSubtitle.trim(),
            description: vDescription.trim(),
            fileId: vFileId.trim(),
            thumbnailUrl: vThumb.trim(),
            durationSeconds: Number(vDuration) || 0,
          }),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        setDashError(data.error || 'ভিডিও সংরক্ষণ করা যায়নি।');
        return;
      }
      setShowVideoModal(false);
      showToast(editingVideo ? 'ভিডিওর তথ্য আপডেট হয়েছে।' : 'নতুন ভিডিও সফলভাবে যোগ হয়েছে।');
      await fetchDashboard();
    } catch {
      setDashError('ভিডিও সংরক্ষণে নেটওয়ার্ক ত্রুটি হয়েছে।');
    } finally {
      setSavingVideo(false);
    }
  };

  const handleToggleVideo = async (videoId: number) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/videos/${videoId}/toggle`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      showToast('ভিডিওর স্ট্যাটাস পরিবর্তন হয়েছে।');
      await fetchDashboard();
    }
  };

  const handleDeleteVideo = async (videoId: number, title: string) => {
    if (!adminToken) return;
    const res = await fetch(`/api/admin/videos/${videoId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      showToast(`"${title}" মুছে ফেলা হয়েছে।`);
      await fetchDashboard();
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingSettings) return;
    setSavingSettings(true);
    setDashError('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ad1_name: ad1Name,
          ad1_id: ad1Id,
          ad1_url: ad1Url,
          ad1_script_url: ad1ScriptUrl,
          ad1_enabled: ad1Enabled,
          ad2_name: ad2Name,
          ad2_id: ad2Id,
          ad2_url: ad2Url,
          ad2_script_url: ad2ScriptUrl,
          ad2_enabled: ad2Enabled,
          countdown_seconds: Number(countdownSeconds) || 20,
          unlock_steps: Number(unlockSteps) || 5,
          private_group_id: privateGroupId.trim(),
          extra_ad_urls: extraAdUrls.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDashError(data.error || 'সেটিংস সংরক্ষণ করা যায়নি।');
        return;
      }
      showToast('বিজ্ঞাপন ও টাইমার সেটিংস সংরক্ষিত হয়েছে।');
      await fetchDashboard();
    } catch {
      setDashError('সেটিংস সেভ করতে সমস্যা হয়েছে।');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleGenerateTestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setDashError('');
    const res = await fetch('/api/admin/test-link', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        videoId: Number(testVideoId),
        telegramUserId: testTgId.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setDashError(data.error || 'টেস্ট লিংক তৈরি করা যায়নি।');
      return;
    }
    setGeneratedLink(data.relativeUrl);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !broadcastText.trim() || broadcasting) return;
    setBroadcasting(true);
    setDashError('');
    try {
      const res = await fetch('/api/admin/broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ message: broadcastText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDashError(data.error || 'ব্রডকাস্ট পাঠানো যায়নি।');
        return;
      }
      setBroadcastText('');
      showToast(`ব্রডকাস্ট সম্পন্ন: ${data.sent}/${data.total} জন ইউজারের কাছে পাঠানো হয়েছে।`);
    } catch {
      setDashError('ব্রডকাস্ট পাঠাতে সমস্যা হয়েছে।');
    } finally {
      setBroadcasting(false);
    }
  };

  if (authStatusLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="h-72 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]" />
      </div>
    );
  }

  // AUTH GATE (First-run Claim or Login)
  if (!adminToken) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-6 sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Shield className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-white">
            {authConfigured ? 'অ্যাডমিন ড্যাশবোর্ড লগইন' : 'প্রথমবার অ্যাডমিন সেটআপ'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            {authConfigured
              ? 'ভিডিও, বিজ্ঞাপন এবং বট পরিসংখ্যান পরিচালনা করতে আপনার অ্যাডমিন তথ্য দিয়ে প্রবেশ করুন।'
              : 'এখনো কোনো অ্যাডমিন অ্যাকাউন্ট তৈরি হয়নি। প্রথম অ্যাডমিন অ্যাকাউন্ট সেটআপ করুন।'}
          </p>

          {authError && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            {!envOverride && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  অ্যাডমিন ইউজারনেম
                </label>
                <input
                  type="text"
                  required
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
            )}

            {!authConfigured && !envOverride && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  প্রদর্শিত নাম
                </label>
                <input
                  type="text"
                  value={authDisplayName}
                  onChange={(e) => setAuthDisplayName(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                পাসওয়ার্ড {!authConfigured && '(কমপক্ষে ৬ অক্ষর)'}
              </label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="min-h-[48px] w-full rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 transition-transform hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
            >
              {authBusy
                ? 'প্রক্রিয়াকরণ হচ্ছে...'
                : authConfigured
                  ? 'ড্যাশবোর্ডে প্রবেশ করুন'
                  : 'অ্যাডমিন অ্যাকাউন্ট তৈরি করুন'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: typeof Activity }[] = [
    { id: 'overview', label: 'সারসংক্ষেপ', icon: Activity },
    { id: 'videos', label: 'ভিডিও সমূহ', icon: Film },
    { id: 'settings', label: 'বিজ্ঞাপন ও টাইমার', icon: Settings },
    { id: 'users', label: 'ব্যবহারকারী ও সেশন', icon: Users },
    { id: 'guide', label: 'সেটআপ গাইড', icon: BookOpen },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      {/* Top Toast */}
      {toastMsg && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-medium text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {dashError && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{dashError}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3">
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
            <div className="border-b border-slate-800 pb-4">
              <p className="text-xs text-slate-400">অ্যাডমিন কন্ট্রোল প্যানেল</p>
              <p className="mt-1 truncate text-base font-bold text-white">
                {adminUser?.displayName || 'প্রধান অ্যাডমিন'}
              </p>
              <p className="font-mono-tabular text-xs text-slate-500">
                @{adminUser?.username || 'admin'}
              </p>
            </div>

            <nav className="mt-4 flex flex-wrap gap-1.5 lg:flex-col">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex min-h-[44px] items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors lg:w-full ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-5 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => {
                  onSetAdminToken(null);
                  setAdminUser(null);
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-sm font-medium text-rose-300 transition-colors hover:bg-rose-500/10"
              >
                <LogOut className="h-4 w-4" />
                লগআউট করুন
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="space-y-6 lg:col-span-9">
          {/* Action Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#111827] px-5 py-4">
            <div>
              <h1 className="text-xl font-bold text-white">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
              <p className="text-xs text-slate-400">
                টেলিগ্রাম বট: {dashboard?.botStatus.connected ? `@${dashboard.botStatus.username} (সংযুক্ত)` : 'সংযুক্ত নয় (BOT_TOKEN সেট করুন)'}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={fetchDashboard}
                disabled={loadingDash}
                className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border border-slate-700 bg-[#0B111E] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
                রিফ্রেশ
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2 text-xs font-bold text-slate-950"
              >
                <Plus className="h-4 w-4" />
                নতুন ভিডিও
              </button>
            </div>
          </div>

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && dashboard && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                  <p className="text-xs text-slate-400">মোট ব্যবহারকারী</p>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-white">
                    {dashboard.stats.totalUsers}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">টেলিগ্রাম নিবন্ধিত ইউজার</p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                  <p className="text-xs text-slate-400">মোট ভিডিও আনলক</p>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-emerald-400">
                    {dashboard.stats.totalUnlocks}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    সফল ডেলিভারি: {dashboard.stats.deliveredSessions}টি সেশন
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                  <p className="text-xs text-slate-400">সক্রিয় ভিডিও</p>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-cyan-400">
                    {dashboard.stats.activeVideos} / {dashboard.stats.totalVideos}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    মোট ভিউ: {dashboard.stats.totalViews}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                  <p className="text-xs text-slate-400">আনলক কনফিগারেশন</p>
                  <p className="font-mono-tabular mt-2 text-3xl font-bold text-amber-300">
                    {dashboard.adSettings.unlock_steps} ধাপ
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    প্রতি ধাপে {dashboard.adSettings.countdown_seconds} সেকেন্ড
                  </p>
                </div>
              </div>

              {/* Bot & End-to-End Signed Test Link Generator */}
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
                      <Bot className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-white">টেলিগ্রাম বট সংযোগ</h2>
                      <p className="text-xs text-slate-400">
                        {dashboard.botStatus.connected
                          ? `সক্রিয় বট: @${dashboard.botStatus.username} (ID: ${dashboard.botStatus.botId})`
                          : dashboard.botStatus.lastError || 'BOT_TOKEN কনফিগার করা হয়নি'}
                      </p>
                    </div>
                  </div>
                  <p className="mt-4 text-xs leading-relaxed text-slate-400">
                    বটে সরাসরি অথবা প্রাইভেট গ্রুপে ভিডিও পাঠাতে চাইলে আপনার টেলিগ্রাম আইডি <code className="text-slate-200">ADMIN_ID</code> এনভায়রনমেন্ট ভেরিয়েবলে যোগ করুন এবং প্রাইভেট গ্রুপে বটকে অ্যাডমিন করে <code className="text-slate-200">/setgroup</code> লিখুন।
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                  <div className="flex items-center gap-2">
                    <Link2 className="h-4 w-4 text-emerald-400" />
                    <h2 className="text-base font-bold text-white">সাইনড আনলক টেস্ট লিংক জেনারেটর</h2>
                  </div>
                  <form onSubmit={handleGenerateTestLink} className="mt-3 space-y-3">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <select
                        value={testVideoId}
                        onChange={(e) => setTestVideoId(e.target.value)}
                        className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B111E] px-3 text-xs text-white"
                      >
                        {dashboard.videos.map((v) => (
                          <option key={v.id} value={v.id}>
                            #{v.id} — {v.title}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={testTgId}
                        onChange={(e) => setTestTgId(e.target.value)}
                        placeholder="টেলিগ্রাম ইউজার আইডি"
                        className="min-h-[42px] rounded-xl border border-slate-700 bg-[#0B111E] px-3 text-xs text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="min-h-[42px] w-full rounded-xl bg-slate-800 px-4 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      সাইনড টেস্ট লিংক তৈরি করুন
                    </button>
                  </form>
                  {generatedLink && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-[#0B111E] p-2.5 text-xs">
                      <span className="truncate font-mono-tabular text-emerald-300">
                        {generatedLink}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate(generatedLink)}
                        className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950"
                      >
                        টেস্ট করুন
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Video-wise Statistics Table */}
              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
                <div className="border-b border-slate-800 px-5 py-4">
                  <h2 className="text-base font-bold text-white">ভিডিও ভিত্তিক পরিসংখ্যান</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-800 bg-[#0B111E] text-xs text-slate-400">
                      <tr>
                        <th className="px-5 py-3 font-medium">শিরোনাম</th>
                        <th className="px-4 py-3 font-medium text-right">ভিউ</th>
                        <th className="px-4 py-3 font-medium text-right">আনলক</th>
                        <th className="px-4 py-3 font-medium">স্ট্যাটাস</th>
                        <th className="px-5 py-3 font-medium text-right">অ্যাকশন</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {dashboard.videos.map((v) => (
                        <tr key={v.id} className="hover:bg-slate-800/30">
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-slate-100">{v.title}</p>
                            <p className="font-mono-tabular text-xs text-slate-500">
                              ID #{v.id} · {v.file_id.slice(0, 22)}...
                            </p>
                          </td>
                          <td className="font-mono-tabular px-4 py-3.5 text-right text-slate-300">
                            {v.view_count}
                          </td>
                          <td className="font-mono-tabular px-4 py-3.5 text-right font-semibold text-emerald-400">
                            {v.unlock_count}
                          </td>
                          <td className="px-4 py-3.5 text-xs">
                            <span
                              className={
                                v.is_enabled === 1 ? 'text-emerald-400' : 'text-slate-500'
                              }
                            >
                              {v.is_enabled === 1 ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => onNavigate(`/unlock/${v.id}`)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                            >
                              <Play className="h-3.5 w-3.5" />
                              প্রিভিউ
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: VIDEOS MANAGEMENT */}
          {activeTab === 'videos' && dashboard && (
            <div className="space-y-4">
              {dashboard.videos.map((video) => (
                <div
                  key={video.id}
                  className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-[#111827] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <div className="h-20 w-36 shrink-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
                      <VideoThumbnail
                        src={video.thumbnail_url}
                        title={video.title}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono-tabular">#{video.id}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            video.is_enabled === 1 ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          {video.is_enabled === 1 ? 'সক্রিয়' : 'বন্ধ'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{video.unlock_count} আনলক</span>
                      </div>
                      <h3 className="mt-1 truncate text-base font-bold text-white">
                        {video.title}
                      </h3>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">
                        {video.description}
                      </p>
                      <p className="font-mono-tabular mt-1 truncate text-[11px] text-slate-500">
                        file_id: {video.file_id}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/unlock/${video.id}`)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
                    >
                      <Play className="h-3.5 w-3.5" />
                      টেস্ট
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleVideo(video.id)}
                      className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-700 bg-[#0B111E] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      {video.is_enabled === 1 ? 'বন্ধ করুন' : 'চালু করুন'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(video)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0B111E] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      সম্পাদনা
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteVideo(video.id, video.title)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      মুছুন
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: AD & TIMER SETTINGS */}
          {activeTab === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="space-y-6 rounded-2xl border border-slate-800 bg-[#111827] p-6"
            >
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                  <Megaphone className="h-5 w-5 text-amber-400" />
                  বিজ্ঞাপন নেটওয়ার্ক কনফিগারেশন
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  প্রতিটি ধাপের উপরে এবং নিচে প্রদর্শিত বিজ্ঞাপন লিংক ও অফিশিয়াল স্ক্রিপ্ট সেট করুন।
                </p>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                {/* Network 1 */}
                <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white">বিজ্ঞাপন নেটওয়ার্ক ১</h3>
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={ad1Enabled}
                        onChange={(e) => setAd1Enabled(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                      সক্রিয়
                    </label>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">নেটওয়ার্কের নাম</label>
                    <input
                      type="text"
                      value={ad1Name}
                      onChange={(e) => setAd1Name(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#111827] px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Ad ID</label>
                    <input
                      type="text"
                      value={ad1Id}
                      onChange={(e) => setAd1Id(e.target.value)}
                      className="font-mono-tabular min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#111827] px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">টার্গেট URL</label>
                    <input
                      type="url"
                      value={ad1Url}
                      onChange={(e) => setAd1Url(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#111827] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">
                      অফিশিয়াল অ্যাড স্ক্রিপ্ট URL (ঐচ্ছিক, HTTPS)
                    </label>
                    <input
                      type="url"
                      value={ad1ScriptUrl}
                      onChange={(e) => setAd1ScriptUrl(e.target.value)}
                      placeholder="https://..."
                      className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#111827] px-3 text-xs text-white"
                    />
                  </div>
                </div>

                {/* Network 2 */}
                <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white">বিজ্ঞাপন নেটওয়ার্ক ২</h3>
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={ad2Enabled}
                        onChange={(e) => setAd2Enabled(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                      সক্রিয়
                    </label>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">নেটওয়ার্কের নাম</label>
                    <input
                      type="text"
                      value={ad2Name}
                      onChange={(e) => setAd2Name(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#111827] px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">Ad ID (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={ad2Id}
                      onChange={(e) => setAd2Id(e.target.value)}
                      className="font-mono-tabular min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#111827] px-3 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">টার্গেট URL</label>
                    <input
                      type="url"
                      value={ad2Url}
                      onChange={(e) => setAd2Url(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#111827] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">
                      অফিশিয়াল অ্যাড স্ক্রিপ্ট URL (ঐচ্ছিক, HTTPS)
                    </label>
                    <input
                      type="url"
                      value={ad2ScriptUrl}
                      onChange={(e) => setAd2ScriptUrl(e.target.value)}
                      placeholder="https://..."
                      className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#111827] px-3 text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Countdown & Steps */}
              <div className="grid gap-5 border-t border-slate-800 pt-5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    প্রতি ধাপের কাউন্টডাউন সময় (সেকেন্ড)
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={120}
                    value={countdownSeconds}
                    onChange={(e) => setCountdownSeconds(e.target.value)}
                    className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    মোট আনলক ধাপের সংখ্যা (ডিফল্ট ৫)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={unlockSteps}
                    onChange={(e) => setUnlockSteps(e.target.value)}
                    className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white"
                  />
                </div>
              </div>

              {/* Extra Sequential Ads + Private Group Storage */}
              <div className="grid gap-5 border-t border-slate-800 pt-5 md:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    অতিরিক্ত বিজ্ঞাপন URL তালিকা (প্রতি লাইনে ১টি URL)
                  </label>
                  <textarea
                    rows={3}
                    value={extraAdUrls}
                    onChange={(e) => setExtraAdUrls(e.target.value)}
                    placeholder={'https://example-ad-network.com/banner-1\nhttps://example-ad-network.com/banner-2'}
                    className="w-full rounded-xl border border-slate-700 bg-[#0B111E] p-3 text-xs text-white placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    প্রতিটি পেজের উপরে ও নিচে একাধিক বিজ্ঞাপন একসাথে ও ধাপে ধাপে চলবে।
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    টেলিগ্রাম প্রাইভেট গ্রুপ / চ্যানেল আইডি (-100...)
                  </label>
                  <input
                    type="text"
                    value={privateGroupId}
                    onChange={(e) => setPrivateGroupId(e.target.value)}
                    placeholder="-1001234567890"
                    className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                    বটকে আপনার প্রাইভেট গ্রুপে <strong className="text-slate-200">Admin</strong> বানান অথবা <code className="text-cyan-300">@BotFather</code> থেকে Group Privacy বন্ধ করুন, তারপর গ্রুপে <code className="text-emerald-300">/setgroup</code> কমান্ড দিন।
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-2.5 text-sm font-bold text-slate-950"
              >
                <Save className="h-4 w-4" />
                {savingSettings ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সংরক্ষণ করুন'}
              </button>
            </form>
          )}

          {/* TAB 4: USERS & SESSIONS */}
          {activeTab === 'users' && dashboard && (
            <div className="space-y-6">
              <form
                onSubmit={handleBroadcast}
                className="rounded-2xl border border-slate-800 bg-[#111827] p-5"
              >
                <h2 className="text-base font-bold text-white">
                  সব ব্যবহারকারীকে ঘোষণা পাঠান (/broadcast)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  নিবন্ধিত সকল টেলিগ্রাম ইউজারদের ইনবক্সে একসাথে বার্তা পাঠান।
                </p>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                  <input
                    type="text"
                    value={broadcastText}
                    onChange={(e) => setBroadcastText(e.target.value)}
                    placeholder="আপনার ঘোষণা বা নতুন ভিডিওর আপডেট লিখুন..."
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={broadcasting || !broadcastText.trim()}
                    className="min-h-[44px] shrink-0 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 text-xs font-bold text-slate-950 disabled:opacity-50"
                  >
                    {broadcasting ? 'পাঠানো হচ্ছে...' : 'ঘোষণা পাঠান'}
                  </button>
                </div>
              </form>

              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
                <div className="border-b border-slate-800 px-5 py-4">
                  <h2 className="text-base font-bold text-white">সাম্প্রতিক টেলিগ্রাম ব্যবহারকারী</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-800 bg-[#0B111E] text-xs text-slate-400">
                      <tr>
                        <th className="px-5 py-3">টেলিগ্রাম আইডি</th>
                        <th className="px-4 py-3">নাম / ইউজারনেম</th>
                        <th className="px-4 py-3 text-right">মোট আনলক</th>
                        <th className="px-5 py-3 text-right">সর্বশেষ সক্রিয়</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {dashboard.stats.recentUsers.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-5 py-8 text-center text-xs text-slate-500">
                            এখনো কোনো টেলিগ্রাম ব্যবহারকারী রেকর্ড হয়নি।
                          </td>
                        </tr>
                      ) : (
                        dashboard.stats.recentUsers.map((u) => (
                          <tr key={u.id}>
                            <td className="font-mono-tabular px-5 py-3 text-slate-200">
                              {u.telegram_id}
                            </td>
                            <td className="px-4 py-3 text-slate-300">
                              {u.first_name || 'ইউজার'} {u.username ? `(@${u.username})` : ''}
                            </td>
                            <td className="font-mono-tabular px-4 py-3 text-right text-emerald-400">
                              {u.total_unlocks}
                            </td>
                            <td className="font-mono-tabular px-5 py-3 text-right text-xs text-slate-400">
                              {new Date(u.last_active_at).toLocaleString('bn-BD')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
                <div className="border-b border-slate-800 px-5 py-4">
                  <h2 className="text-base font-bold text-white">আনলক সেশন অডিট লগ</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-800 bg-[#0B111E] text-xs text-slate-400">
                      <tr>
                        <th className="px-5 py-3">ভিডিও</th>
                        <th className="px-4 py-3">ইউজার</th>
                        <th className="px-4 py-3">ধাপ</th>
                        <th className="px-4 py-3">অবস্থা</th>
                        <th className="px-5 py-3 text-right">সময়</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {dashboard.stats.recentSessions.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-xs text-slate-500">
                            এখনো কোনো আনলক সেশন তৈরি হয়নি।
                          </td>
                        </tr>
                      ) : (
                        dashboard.stats.recentSessions.map((s) => (
                          <tr key={s.id}>
                            <td className="px-5 py-3 text-slate-200">{s.video_title}</td>
                            <td className="font-mono-tabular px-4 py-3 text-xs text-slate-400">
                              {s.telegram_user_id}
                            </td>
                            <td className="font-mono-tabular px-4 py-3 text-xs text-slate-300">
                              {s.current_step}/{s.required_steps}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <span
                                className={
                                  s.status === 'delivered'
                                    ? 'text-emerald-400'
                                    : s.status === 'completed'
                                      ? 'text-cyan-400'
                                      : 'text-amber-300'
                                }
                              >
                                {s.status === 'delivered'
                                  ? 'ডেলিভারড'
                                  : s.status === 'completed'
                                    ? 'সম্পন্ন'
                                    : 'চলমান'}
                              </span>
                            </td>
                            <td className="font-mono-tabular px-5 py-3 text-right text-xs text-slate-400">
                              {new Date(s.created_at).toLocaleString('bn-BD')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: SETUP & DEPLOYMENT GUIDE */}
          {activeTab === 'guide' && (
            <div className="space-y-5 rounded-2xl border border-slate-800 bg-[#111827] p-6 text-sm leading-relaxed text-slate-300">
              <h2 className="text-lg font-bold text-white">
                টেলিগ্রাম বট সংযোগ, বিজ্ঞাপন এবং ডিপ্লয়মেন্ট নির্দেশিকা
              </h2>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
                <h3 className="font-bold text-emerald-400">
                  ০১. টেলিগ্রাম বট তৈরি ও BOT_TOKEN এবং ADMIN_ID যুক্ত করা
                </h3>
                <ol className="list-inside list-decimal space-y-1 text-xs text-slate-300">
                  <li>টেলিগ্রামে <code className="text-cyan-300">@BotFather</code> ওপেন করে <code className="text-cyan-300">/newbot</code> কমান্ড দিন।</li>
                  <li>প্রাপ্ত টোকেনটি <code className="text-cyan-300">BOT_TOKEN</code> হিসেবে সেট করুন।</li>
                  <li>বটে <code className="text-cyan-300">/myid</code> পাঠিয়ে আপনার টেলিগ্রাম আইডি নিন এবং <code className="text-cyan-300">ADMIN_ID</code>-এ যোগ করুন।</li>
                  <li><code className="text-cyan-300">APP_URL</code> হিসেবে আপনার পাবলিক ডোমেইন/সার্ভার URL সেট করুন।</li>
                </ol>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
                <h3 className="font-bold text-cyan-400">
                  ০২. প্রাইভেট গ্রুপ/চ্যানেল ও মোবাইল থেকে ভিডিও আপলোড এবং ডেলিভারি
                </h3>
                <ul className="list-inside list-disc space-y-1 text-xs text-slate-300">
                  <li>
                    <strong className="text-white">প্রাইভেট গ্রুপ থেকে আপলোড:</strong> বটকে আপনার প্রাইভেট গ্রুপ বা চ্যানেলে <strong className="text-emerald-300">Admin</strong> করুন এবং গ্রুপের মধ্যে <code className="text-emerald-300">/setgroup</code> কমান্ড দিন (অথবা <code className="text-cyan-300">/groupid</code> দিয়ে আইডি দেখে ড্যাশবোর্ডে বসান)। এরপর গ্রুপে যেকোনো ভিডিও পোস্ট করলেই বট স্বয়ংক্রিয়ভাবে সেটি সেভ ও প্রকাশ করবে।
                  </li>
                  <li>
                    <strong className="text-white">সরাসরি বটে আপলোড:</strong> মোবাইল থেকে বটে <code className="text-emerald-300">/upload</code> লিখে অথবা সরাসরি ভিডিও পাঠান এবং শিরোনাম দিন।
                  </li>
                  <li>
                    <strong className="text-white">ব্যবহারকারীর ইনবক্সে ডেলিভারি:</strong> ব্যবহারকারীরা বটে <code className="text-cyan-300">/start</code> বা &ldquo;🎬 ভিডিও দেখুন&rdquo; লিংক থেকে আনলক সম্পন্ন করলে বট প্রাইভেট গ্রুপ বা stored file_id থেকে সরাসরি ব্যবহারকারীর ইনবক্সে ভিডিও পাঠিয়ে দেবে।
                  </li>
                </ul>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
                <h3 className="font-bold text-amber-300">
                  ০৩. Adsterra এবং Theadbid বিজ্ঞাপন সেটআপ
                </h3>
                <p className="text-xs text-slate-300">
                  &ldquo;বিজ্ঞাপন ও টাইমার&rdquo; ট্যাবে গিয়ে আপনার Adsterra (ID: 32894147), Theadbid এবং অতিরিক্ত বিজ্ঞাপন লিংক, অফিশিয়াল HTTPS স্ক্রিপ্ট URL, কাউন্টডাউন সেকেন্ড (২০ সেকেন্ড) এবং আনলক ধাপ (৫ ধাপ) কনফিগার করুন।
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
                <h3 className="font-bold text-white">০৪. ডিপ্লয়মেন্ট কমান্ড (Node.js ও Python এডিশন)</h3>
                <pre className="font-mono-tabular overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-emerald-300">
{`# Node.js + Telegraf + React (লাইভ প্রজেক্ট)
npm install
npm run build
NODE_ENV=production npm start

# Python + Aiogram + FastAPI (python_edition/ ফোল্ডার)
pip install -r python_edition/requirements.txt
python python_edition/main.py`}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ADD / EDIT VIDEO MODAL */}
      {showVideoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-800 bg-[#111827] p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h2 className="text-lg font-bold text-white">
                {editingVideo ? 'ভিডিও সম্পাদনা করুন' : 'নতুন ভিডিও যোগ করুন'}
              </h2>
              <button
                type="button"
                onClick={() => setShowVideoModal(false)}
                className="rounded-lg px-2.5 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                বন্ধ করুন
              </button>
            </div>

            {!editingVideo && (
              <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-[#0B111E] p-1">
                <button
                  type="button"
                  onClick={() => setUploadMode('file_id')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                    uploadMode === 'file_id'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Telegram file_id দিয়ে
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('file_upload')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                    uploadMode === 'file_upload'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  সরাসরি ভিডিও ফাইল আপলোড
                </button>
              </div>
            )}

            <form onSubmit={handleSaveVideo} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  ভিডিওর শিরোনাম *
                </label>
                <input
                  type="text"
                  required
                  value={vTitle}
                  onChange={(e) => setVTitle(e.target.value)}
                  placeholder="ভিডিওর আকর্ষণীয় বাংলা শিরোনাম লিখুন"
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  উপ-শিরোনাম / ক্যাটাগরি
                </label>
                <input
                  type="text"
                  value={vSubtitle}
                  onChange={(e) => setVSubtitle(e.target.value)}
                  placeholder="যেমন: পর্ব ০১ · টিউটোরিয়াল"
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">বিবরণ</label>
                <textarea
                  rows={3}
                  value={vDescription}
                  onChange={(e) => setVDescription(e.target.value)}
                  placeholder="ভিডিও সম্পর্কে সংক্ষিপ্ত বিবরণ..."
                  className="w-full rounded-xl border border-slate-700 bg-[#0B111E] p-3.5 text-sm text-white"
                />
              </div>

              {uploadMode === 'file_id' || editingVideo ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    টেলিগ্রাম File ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={vFileId}
                    onChange={(e) => setVFileId(e.target.value)}
                    placeholder="BAACAgUAAxkBAAI..."
                    className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-xs text-white"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    ভিডিও ফাইল নির্বাচন করুন (সর্বোচ্চ ৫০ মেগাবাইট) *
                  </label>
                  <label className="flex min-h-[60px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-[#0B111E] p-4 text-xs text-slate-300 hover:border-emerald-500">
                    <Upload className="h-4 w-4 text-emerald-400" />
                    <span>{vFile ? vFile.name : 'MP4 / ভিডিও ফাইল বাছাই করুন'}</span>
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => setVFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  থাম্বনেইল ছবি URL
                </label>
                <input
                  type="text"
                  value={vThumb}
                  onChange={(e) => setVThumb(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-xs text-white"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {PRESET_THUMBNAILS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setVThumb(preset.url)}
                      className="rounded-lg border border-slate-700 bg-[#0B111E] px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  সময়কাল (সেকেন্ডে)
                </label>
                <input
                  type="number"
                  min={0}
                  value={vDuration}
                  onChange={(e) => setVDuration(e.target.value)}
                  className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 text-sm text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowVideoModal(false)}
                  className="min-h-[44px] rounded-xl border border-slate-700 px-5 text-xs font-semibold text-slate-300"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingVideo}
                  className="min-h-[44px] rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 text-xs font-bold text-slate-950 disabled:opacity-60"
                >
                  {savingVideo ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
