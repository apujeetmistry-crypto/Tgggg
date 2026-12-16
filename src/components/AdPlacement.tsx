import { useEffect, useMemo, useRef } from 'react';
import type { AdSettings } from '../types';

interface AdPlacementProps {
  position: 'top' | 'bottom';
  stepNumber: number;
  settings: AdSettings;
}

interface AdEntry {
  name: string;
  adId: string;
  url: string;
  scriptUrl: string;
}

function getSafeExternalUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getSafeScriptUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function AdPlacement({ position, stepNumber, settings }: AdPlacementProps) {
  const scriptContainerRef = useRef<HTMLDivElement | null>(null);

  const activeList = useMemo<AdEntry[]>(() => {
    const list: AdEntry[] = [];
    if (settings.ad1_enabled && (settings.ad1_url || settings.ad1_script_url)) {
      list.push({
        name: settings.ad1_name || 'Adsterra',
        adId: settings.ad1_id || '',
        url: settings.ad1_url || '',
        scriptUrl: settings.ad1_script_url || '',
      });
    }
    if (settings.ad2_enabled && (settings.ad2_url || settings.ad2_script_url)) {
      list.push({
        name: settings.ad2_name || 'Theadbid',
        adId: settings.ad2_id || '',
        url: settings.ad2_url || '',
        scriptUrl: settings.ad2_script_url || '',
      });
    }
    if (settings.extra_ad_urls) {
      const extras = settings.extra_ad_urls
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      extras.forEach((url, idx) => {
        if (getSafeExternalUrl(url)) {
          list.push({
            name: `Ad Network ${idx + 3}`,
            adId: '',
            url,
            scriptUrl: '',
          });
        }
      });
    }
    return list;
  }, [settings]);

  // Sequence ads one after another across Top/Bottom and Steps 1..N
  const slotIndex =
    activeList.length > 0
      ? ((stepNumber - 1) * 2 + (position === 'bottom' ? 1 : 0)) % activeList.length
      : 0;
  const activeNetwork = activeList[slotIndex] || null;
  const safeHref = activeNetwork ? getSafeExternalUrl(activeNetwork.url) : null;
  const safeScriptSrc = activeNetwork ? getSafeScriptUrl(activeNetwork.scriptUrl) : null;

  useEffect(() => {
    const container = scriptContainerRef.current;
    if (!container) return;
    container.innerHTML = '';

    if (!safeScriptSrc) return;
    const script = document.createElement('script');
    script.src = safeScriptSrc;
    script.async = true;
    script.setAttribute('data-cfasync', 'false');
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [safeScriptSrc, stepNumber, position]);

  if (!activeNetwork || (!safeHref && !safeScriptSrc)) {
    return null;
  }

  return (
    <aside
      aria-label={position === 'top' ? 'উপরের বিজ্ঞাপন' : 'নিচের বিজ্ঞাপন'}
      className="w-full overflow-hidden rounded-xl border border-slate-800/90 bg-[#111827] p-2.5 sm:p-3"
    >
      <div className="mb-2 flex items-center justify-between px-1 text-[11px] text-slate-400">
        <span>বিজ্ঞাপন</span>
        <span className="font-mono-tabular text-slate-500">
          {activeNetwork.name}
          {activeNetwork.adId ? ` · ${activeNetwork.adId}` : ''}
        </span>
      </div>

      {/* Official Ad Network Script Slot (if HTTPS script URL is configured) */}
      {safeScriptSrc && (
        <div
          ref={scriptContainerRef}
          className="min-h-[90px] w-full overflow-hidden rounded-lg bg-[#0B111E]"
        />
      )}

      {/* Direct live ad viewport without any "Visit" placeholder button */}
      {!safeScriptSrc && safeHref && (
        <div className="w-full overflow-hidden rounded-lg border border-slate-800/70 bg-[#0B111E]">
          <iframe
            key={`${position}-${stepNumber}-${safeHref}`}
            src={safeHref}
            title={`${activeNetwork.name} বিজ্ঞাপন (ধাপ ${stepNumber})`}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
            sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
            className="h-[220px] w-full border-0 sm:h-[260px]"
          />
        </div>
      )}
    </aside>
  );
}
