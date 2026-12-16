import { useEffect, useState } from 'react';
import { Play, Send, ShieldCheck, Timer, Unlock } from 'lucide-react';
import type { BotPublicInfo, PublicVideo } from '../types';
import { VideoThumbnail } from './VideoThumbnail';

interface PublicCatalogProps {
  onNavigate: (path: string) => void;
}

export function PublicCatalog({ onNavigate }: PublicCatalogProps) {
  const [videos, setVideos] = useState<PublicVideo[]>([]);
  const [bot, setBot] = useState<BotPublicInfo>({ configured: false, connected: false, username: '' });
  const [unlockSteps, setUnlockSteps] = useState(3);
  const [countdownSeconds, setCountdownSeconds] = useState(10);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/public/videos')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setVideos(data.videos || []);
        if (data.bot) setBot(data.bot);
        if (data.unlockSteps) setUnlockSteps(data.unlockSteps);
        if (data.countdownSeconds) setCountdownSeconds(data.countdownSeconds);
      })
      .catch(() => {
        // handled cleanly with empty state
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      {/* Hero Section */}
      <section className="rounded-2xl border border-slate-800/90 bg-[#111827] p-6 sm:p-10">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold tracking-wide text-emerald-400">
              টেলিগ্রাম ভিডিও ডেলিভারি ও ভেরিফিকেশন পোর্টাল
            </p>
            <h1 className="mt-2.5 text-balance text-3xl font-bold leading-tight text-white sm:text-4xl">
              নিরাপদ ৩-ধাপের যাচাই শেষে সরাসরি টেলিগ্রামে ভিডিও পান
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300">
              যেকোনো ভিডিওর &ldquo;🎬 ভিডিও দেখুন&rdquo; বাটনে ক্লিক করে {unlockSteps}টি সহজ ধাপ সম্পন্ন করুন। প্রতিটি ধাপ সার্ভার থেকে যাচাই হওয়ার পর ভিডিওটি সরাসরি আপনার টেলিগ্রাম চ্যাটে পৌঁছে যাবে।
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3.5">
              {bot.connected && bot.username ? (
                <a
                  href={`https://t.me/${bot.username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-3 text-sm font-bold text-slate-950 transition-transform hover:brightness-105 active:scale-[0.99]"
                >
                  <Send className="h-4 w-4" />
                  টেলিগ্রাম বটে যান (@{bot.username})
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('/admin')}
                  className="inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-3 text-sm font-bold text-slate-950 transition-transform hover:brightness-105 active:scale-[0.99]"
                >
                  অ্যাডমিন প্যানেল ও বট সেটআপ
                </button>
              )}

              <a
                href="#video-library"
                className="inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl border border-slate-700 bg-[#0B111E] px-5 py-3 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800/70"
              >
                <Play className="h-4 w-4 text-emerald-400" />
                ভিডিও তালিকা দেখুন
              </a>
            </div>
          </div>

          {/* 3-Step Summary Strip */}
          <div className="grid gap-3 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-1">
            <div className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <Timer className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  ০১. {unlockSteps}টি ভেরিফিকেশন ধাপ
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  প্রতিটি ধাপে {countdownSeconds} সেকেন্ডের নিরাপদ কাউন্টডাউন।
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  ০২. সাইনড সেশন সুরক্ষা
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  কোনো ধাপ এড়িয়ে যাওয়া বা ডুপ্লিকেট ডেলিভারি সম্ভব নয়।
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl border border-slate-800 bg-[#0B111E] p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <Unlock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  ০৩. স্বয়ংক্রিয় টেলিগ্রাম ডেলিভারি
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  সংরক্ষিত file_id ব্যবহার করে তাৎক্ষণিক ভিডিও প্রেরণ।
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Video Library Grid */}
      <section id="video-library" className="mt-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-white">উপলব্ধ ভিডিও সমূহ</h2>
            <p className="mt-1 text-sm text-slate-400">
              প্রতিটি ভিডিওর নিচে থাকা বাটনে ক্লিক করে {unlockSteps}-ধাপের আনলক প্রক্রিয়া শুরু করুন।
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-slate-400">
            মোট সক্রিয় ভিডিও: {videos.length}টি
          </span>
        </div>

        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-80 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]"
              />
            ))}
          </div>
        ) : videos.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-10 text-center">
            <p className="text-base font-medium text-slate-200">এখনো কোনো ভিডিও প্রকাশ করা হয়নি</p>
            <p className="mt-1 text-sm text-slate-400">
              অ্যাডমিন প্যানেল থেকে নতুন ভিডিও যোগ করুন অথবা টেলিগ্রাম বটে ভিডিও আপলোড করুন।
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950"
            >
              অ্যাডমিন প্যানেলে যান
            </button>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((video) => (
              <article
                key={video.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#111827] transition-colors hover:border-slate-700"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                  <VideoThumbnail
                    src={video.thumbnail_url}
                    title={video.title}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  {video.duration_seconds > 0 && (
                    <span className="font-mono-tabular absolute right-3 bottom-3 rounded-md bg-black/75 px-2 py-0.5 text-xs font-medium text-slate-100">
                      {Math.floor(video.duration_seconds / 60)}:
                      {String(video.duration_seconds % 60).padStart(2, '0')}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>{video.subtitle || 'ভিডিও রিলিজ'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {new Date(video.created_at).toLocaleDateString('bn-BD', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{video.unlock_count} আনলক</span>
                  </div>

                  <h3 className="mt-2 line-clamp-2 text-lg font-bold leading-snug text-white">
                    {video.title}
                  </h3>

                  {video.description && (
                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-400">
                      {video.description}
                    </p>
                  )}

                  <div className="mt-auto pt-5">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/unlock/${video.id}`)}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-transform hover:brightness-105 active:scale-[0.98]"
                    >
                      🎬 ভিডিও দেখুন
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
