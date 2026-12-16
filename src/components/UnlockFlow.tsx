import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { AdSettings, BotPublicInfo, PublicVideo, UnlockSessionState } from '../types';
import { AdPlacement } from './AdPlacement';

interface UnlockFlowProps {
  videoId: number;
  adminToken: string | null;
  onNavigate: (path: string) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        ready?: () => void;
        expand?: () => void;
        close?: () => void;
      };
    };
  }
}

export function UnlockFlow({ videoId, adminToken, onNavigate }: UnlockFlowProps) {
  const [loadingVideo, setLoadingVideo] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [video, setVideo] = useState<PublicVideo | null>(null);
  const [adSettings, setAdSettings] = useState<AdSettings | null>(null);
  const [botInfo, setBotInfo] = useState<BotPublicInfo>({
    configured: false,
    connected: false,
    username: '',
  });

  const [sessionToken, setSessionToken] = useState<string>('');
  const [session, setSession] = useState<UnlockSessionState | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const [starting, setStarting] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [actionError, setActionError] = useState('');

  const [tgIdInput, setTgIdInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);

  const [deliveryResult, setDeliveryResult] = useState<{
    ok: boolean;
    mode: string;
    message: string;
    claimUrl?: string;
  } | null>(null);

  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);

  const startSession = useCallback(
    async (opts: { otpToken?: string; previewMode?: boolean } = {}) => {
      setStarting(true);
      setActionError('');
      try {
        const tg = urlParams.get('tg') || '';
        const exp = urlParams.get('exp') || '';
        const sig = urlParams.get('sig') || '';
        const initData = window.Telegram?.WebApp?.initData || '';

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (adminToken) {
          headers.Authorization = `Bearer ${adminToken}`;
        }

        const res = await fetch('/api/unlock/start', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            videoId,
            tg,
            exp,
            sig,
            initData,
            otpToken: opts.otpToken || '',
            previewMode: opts.previewMode === true,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          if (!data.requiresTelegramAuth) {
            setActionError(data.error || 'সেশন শুরু করা যায়নি।');
          }
          return;
        }

        const offset = Date.now() - data.session.serverNow;
        setServerOffsetMs(offset);
        setSessionToken(data.sessionToken);
        setSession(data.session);
        setRemainingSeconds(data.session.countdownSeconds);
      } catch {
        setActionError('সার্ভারের সাথে সংযোগ করতে সমস্যা হয়েছে।');
      } finally {
        setStarting(false);
      }
    },
    [videoId, urlParams, adminToken]
  );

  useEffect(() => {
    window.Telegram?.WebApp?.ready?.();
    window.Telegram?.WebApp?.expand?.();
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoadingVideo(true);
      setLoadError('');
      try {
        const res = await fetch(`/api/public/videos/${videoId}`);
        const data = await res.json();
        if (!active) return;

        if (!res.ok) {
          setLoadError(data.error || 'ভিডিওটি খুঁজে পাওয়া যায়নি।');
          return;
        }

        setVideo(data.video);
        setAdSettings(data.settings);
        setBotInfo(data.bot);

        const hasSignedParams = Boolean(urlParams.get('tg') && urlParams.get('exp') && urlParams.get('sig'));
        const hasInitData = Boolean(window.Telegram?.WebApp?.initData);
        if (hasSignedParams || hasInitData) {
          await startSession();
        }
      } catch {
        if (active) setLoadError('তথ্য লোড করতে সমস্যা হয়েছে।');
      } finally {
        if (active) setLoadingVideo(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [videoId, urlParams, startSession]);

  useEffect(() => {
    if (!session || session.status !== 'in_progress') {
      setRemainingSeconds(0);
      return;
    }

    const updateTimer = () => {
      const estimatedServerNow = Date.now() - serverOffsetMs;
      const elapsedSec = (estimatedServerNow - session.stepStartedAt) / 1000;
      const left = Math.max(0, Math.ceil(session.countdownSeconds - elapsedSec));
      setRemainingSeconds(left);
    };

    updateTimer();
    const timer = window.setInterval(updateTimer, 250);
    return () => window.clearInterval(timer);
  }, [session, serverOffsetMs]);

  const handleAdvanceStep = async () => {
    if (!session || !sessionToken || advancing) return;
    setAdvancing(true);
    setActionError('');
    try {
      const adNetwork =
        session.currentStep % 2 === 1
          ? adSettings?.ad1_name || 'Adsterra'
          : adSettings?.ad2_name || 'Theadbid';

      const res = await fetch('/api/unlock/advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionToken,
          stepNumber: session.currentStep,
          adNetwork,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'পরবর্তী ধাপে যাওয়া যায়নি।');
        return;
      }
      setServerOffsetMs(Date.now() - data.session.serverNow);
      setSession(data.session);
      if (data.session.status === 'in_progress') {
        setRemainingSeconds(data.session.countdownSeconds);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setActionError('নেটওয়ার্ক ত্রুটি হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setAdvancing(false);
    }
  };

  const handleDeliverVideo = async () => {
    if (!sessionToken || delivering) return;
    setDelivering(true);
    setActionError('');
    try {
      const res = await fetch('/api/unlock/deliver', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'ভিডিও পাঠানো যায়নি।');
        return;
      }
      setDeliveryResult({
        ok: true,
        mode: data.mode || 'telegram',
        message: data.message,
        claimUrl: data.claimUrl,
      });
      setSession((prev) => (prev ? { ...prev, status: 'delivered' } : prev));
    } catch {
      setActionError('ভিডিও পাঠাতে সার্ভার সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setDelivering(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpBusy) return;
    setOtpBusy(true);
    setActionError('');
    try {
      const res = await fetch('/api/unlock/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId, telegramUserId: tgIdInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'ওটিপি পাঠানো যায়নি।');
        return;
      }
      setOtpSent(true);
    } catch {
      setActionError('ওটিপি অনুরোধ পাঠানো যায়নি।');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpBusy) return;
    setOtpBusy(true);
    setActionError('');
    try {
      const res = await fetch('/api/unlock/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId,
          telegramUserId: tgIdInput.trim(),
          otpCode: otpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'ভুল কোড।');
        return;
      }
      await startSession({ otpToken: data.otpToken });
    } catch {
      setActionError('কোড যাচাই করা যায়নি।');
    } finally {
      setOtpBusy(false);
    }
  };

  if (loadingVideo) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]" />
        <div className="mt-4 h-36 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]" />
      </div>
    );
  }

  if (loadError || !video || !adSettings) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-8">
          <AlertCircle className="mx-auto h-12 w-12 text-rose-400" />
          <h1 className="mt-4 text-xl font-bold text-slate-100">ভিডিও পাওয়া যায়নি</h1>
          <p className="mt-2 text-sm text-slate-400">
            {loadError || 'অনুরোধকৃত ভিডিওটি বর্তমানে উপলব্ধ নয়।'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-800 px-5 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-700"
          >
            <ArrowLeft className="h-4 w-4" />
            ভিডিও লাইব্রেরিতে ফিরুন
          </button>
        </div>
      </div>
    );
  }

  const totalSteps = session?.requiredSteps ?? adSettings.unlock_steps;
  const activeStep = session?.currentStep ?? 1;
  const countdownDuration = session?.countdownSeconds ?? adSettings.countdown_seconds;
  const progressRatio =
    session && session.status === 'in_progress' && countdownDuration > 0
      ? Math.min(1, Math.max(0, (countdownDuration - remainingSeconds) / countdownDuration))
      : session?.status === 'completed' || session?.status === 'delivered'
        ? 1
        : 0;

  const isInTelegramWebApp = Boolean(window.Telegram?.WebApp?.initData);
  const botWebLink = botInfo.username
    ? `https://web.telegram.org/k/#?tgaddr=${encodeURIComponent(
        `tg://resolve?domain=${botInfo.username}&start=video_${video.id}`
      )}`
    : '';
  const botWebChatLink = botInfo.username
    ? `https://web.telegram.org/k/#@${botInfo.username}`
    : '';

  return (
    <div className="mx-auto max-w-3xl px-4 py-4 sm:py-6">
      {/* TOP LIVE ADVERTISEMENT */}
      {session && session.status !== 'delivered' && (
        <div className="mb-4">
          <AdPlacement position="top" stepNumber={activeStep} settings={adSettings} />
        </div>
      )}

      {/* MIDDLE: ONLY STEP INDICATOR + COUNTDOWN + STEP BUTTON */}
      <section className="animate-step-enter rounded-2xl border border-slate-800/90 bg-[#111827] p-4 sm:p-6">
        {/* Step Progress Bar */}
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: totalSteps }, (_, idx) => {
            const stepNum = idx + 1;
            const isDone =
              Boolean(deliveryResult) ||
              (session?.status === 'completed' && stepNum <= totalSteps) ||
              (session ? stepNum < activeStep : false);
            const isCurrent =
              !deliveryResult &&
              session &&
              session.status === 'in_progress' &&
              stepNum === activeStep;

            return (
              <div
                key={stepNum}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                  isDone
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : isCurrent
                      ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-[#0B111E] text-slate-500'
                }`}
              >
                {isDone ? (
                  <Check className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <span className="font-mono-tabular">{stepNum}</span>
                )}
                <span className="truncate">ধাপ {stepNum}</span>
              </div>
            );
          })}
        </div>

        {actionError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{actionError}</span>
          </div>
        )}

        {/* STATE A: TELEGRAM IDENTITY GATE (only when opened without signed link) */}
        {!session && !deliveryResult && (
          <div className="mt-5 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-100">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>টেলিগ্রাম পরিচয় যাচাই করে আনলক শুরু করুন</span>
            </div>

            <div className="mt-4 flex flex-col gap-2.5">
              {botWebLink && (
                <a
                  href={botWebLink}
                  target="_self"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950"
                >
                  <Send className="h-4 w-4" />
                  টেলিগ্রাম ওয়েবে ওপেন করুন (@{botInfo.username})
                </a>
              )}

              {(!botInfo.connected || adminToken) && (
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => startSession({ previewMode: true })}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  {starting ? 'শুরু হচ্ছে...' : `ধাপ ১ শুরু করুন (${video.title})`}
                </button>
              )}

              {botInfo.connected && (
                <div className="mt-2 border-t border-slate-800/80 pt-3">
                  <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-300">
                    <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
                    টেলিগ্রাম আইডি দিয়ে ওটিপি যাচাই
                  </p>
                  {!otpSent ? (
                    <form onSubmit={handleRequestOtp} className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={tgIdInput}
                        onChange={(e) => setTgIdInput(e.target.value)}
                        placeholder="টেলিগ্রাম আইডি (/myid)"
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-[#111827] px-3 text-sm text-white"
                      />
                      <button
                        type="submit"
                        disabled={otpBusy}
                        className="min-h-[44px] shrink-0 rounded-xl bg-slate-800 px-4 text-xs font-semibold text-white"
                      >
                        {otpBusy ? 'পাঠানো হচ্ছে...' : 'ওটিপি পাঠান'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="৬ ডিজিটের কোড"
                        className="font-mono-tabular min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-[#111827] px-3 text-sm text-white"
                      />
                      <button
                        type="submit"
                        disabled={otpBusy}
                        className="min-h-[44px] shrink-0 rounded-xl bg-emerald-500 px-5 text-xs font-bold text-slate-950"
                      >
                        {otpBusy ? 'যাচাই হচ্ছে...' : 'শুরু করুন'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STATE B: ACTIVE COUNTDOWN STEP — ONLY TIMER + STEP BUTTON */}
        {session && session.status === 'in_progress' && (
          <div className="mt-4 flex flex-col items-center gap-4 text-center">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <svg className="h-20 w-20 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="rgba(30, 41, 59, 0.9)"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="url(#timerGradient)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 42}
                  strokeDashoffset={2 * Math.PI * 42 * (1 - progressRatio)}
                  className="transition-[stroke-dashoffset] duration-200"
                />
                <defs>
                  <linearGradient id="timerGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#06b6d4" />
                  </linearGradient>
                </defs>
              </svg>
              <span className="font-mono-tabular absolute text-2xl font-bold text-white">
                {remainingSeconds}
              </span>
            </div>

            <button
              type="button"
              disabled={remainingSeconds > 0 || advancing}
              onClick={handleAdvanceStep}
              className={`inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold transition-all ${
                remainingSeconds > 0 || advancing
                  ? 'cursor-not-allowed border border-slate-800 bg-slate-900 text-slate-500'
                  : 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-105 active:scale-[0.99]'
              }`}
            >
              {remainingSeconds > 0 ? (
                <>
                  <Clock className="h-4 w-4" />
                  ধাপ {activeStep} — অপেক্ষা করুন ({remainingSeconds} সেকেন্ড)
                </>
              ) : advancing ? (
                'যাচাই করা হচ্ছে...'
              ) : activeStep < totalSteps ? (
                <>
                  পরবর্তী ধাপ (ধাপ {activeStep + 1})
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  চূড়ান্ত ধাপ সম্পন্ন করুন
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        )}

        {/* STATE C: ALL STEPS DONE -> GET VIDEO BUTTON ONLY */}
        {session && session.status === 'completed' && !deliveryResult && (
          <div className="mt-4">
            <button
              type="button"
              disabled={delivering}
              onClick={handleDeliverVideo}
              className="inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-3.5 text-base font-bold text-slate-950 shadow-lg shadow-emerald-500/25 transition-transform hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
            >
              <Send className="h-5 w-5" />
              {delivering ? 'টেলিগ্রামে পাঠানো হচ্ছে...' : '🎬 ভিডিও সংগ্রহ করুন (Get Video)'}
            </button>
          </div>
        )}

        {/* STATE D: DELIVERED */}
        {deliveryResult && (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-[#0B111E] p-5 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
            <p className="mt-3 text-sm font-medium text-emerald-200">{deliveryResult.message}</p>
            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              {deliveryResult.claimUrl ? (
                <a
                  href={deliveryResult.claimUrl}
                  target="_self"
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-2.5 text-sm font-bold text-slate-950"
                >
                  <Send className="h-4 w-4" />
                  টেলিগ্রাম ওয়েবে বট চালু করে ভিডিও নিন
                </a>
              ) : isInTelegramWebApp ? (
                <button
                  type="button"
                  onClick={() => window.Telegram?.WebApp?.close?.()}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-2.5 text-sm font-bold text-slate-950"
                >
                  <Send className="h-4 w-4" />
                  টেলিগ্রাম চ্যাটে ফিরুন
                </button>
              ) : (
                botWebChatLink && (
                  <a
                    href={botWebChatLink}
                    target="_self"
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-2.5 text-sm font-bold text-slate-950"
                  >
                    <Send className="h-4 w-4" />
                    টেলিগ্রাম ওয়েবে ফিরে যান
                  </a>
                )
              )}
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800/80 px-5 py-2.5 text-sm font-semibold text-slate-100"
              >
                সব ভিডিও
              </button>
            </div>
          </div>
        )}
      </section>

      {/* BOTTOM LIVE ADVERTISEMENT */}
      {session && session.status !== 'delivered' && (
        <div className="mt-4">
          <AdPlacement position="bottom" stepNumber={activeStep} settings={adSettings} />
        </div>
      )}
    </div>
  );
}
