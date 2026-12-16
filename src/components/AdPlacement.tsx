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

function AdScriptSlot({ scriptUrl }: { scriptUrl: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = '';

    const script = document.createElement('script');
    script.src = scriptUrl;
    script.async = true;
    script.setAttribute('data-cfasync', 'false');
    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [scriptUrl]);

  return (
    <div
      ref={containerRef}
      className="min-h-[90px] w-full overflow-hidden rounded-lg bg-[#0B111E]"
    />
  );
}

export function AdPlacement({ position, stepNumber, settings }: AdPlacementProps) {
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
            name: `অ্যাড নেটওয়ার্ক ${idx + 3}`,
            adId: '',
            url,
            scriptUrl: '',
          });
        }
      });
    }
    return list;
  }, [settings]);

  // Show multiple ads per section (minimum 2 top + 2 bottom = 4+ ads per page;
  // scales up automatically when extra ad URLs are configured)
  const slots = useMemo(() => {
    if (activeList.length === 0) return [];
    const totalPerPage = Math.min(6, Math.max(4, activeList.length));
    const topCount = Math.ceil(totalPerPage / 2);
    const bottomCount = totalPerPage - topCount;
    const count = position === 'top' ? topCount : bottomCount;
    const sectionOffset = position === 'top' ? 0 : topCount;

    return Array.from({ length: count }, (_, idx) => {
      const listIndex = ((stepNumber - 1) * 2 + sectionOffset + idx) % activeList.length;
      return {
        entry: activeList[listIndex],
        slotNum: idx + 1,
      };
    });
  }, [activeList, position, stepNumber]);

  if (slots.length === 0) {
    return null;
  }

  return (
    <aside
      aria-label={position === 'top' ? 'উপরের বিজ্ঞাপনসমূহ' : 'নিচের বিজ্ঞাপনসমূহ'}
      className="grid gap-3"
    >
      {slots.map(({ entry, slotNum }) => {
        const safeHref = getSafeExternalUrl(entry.url);
        const safeScriptSrc = getSafeScriptUrl(entry.scriptUrl);
        if (!safeHref && !safeScriptSrc) return null;

        return (
          <div
            key={`${position}-${stepNumber}-${slotNum}-${entry.name}-${safeHref || safeScriptSrc}`}
            className="w-full overflow-hidden rounded-xl border border-slate-800/90 bg-[#111827] p-2.5"
          >
            <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-slate-400">
              <span>বিজ্ঞাপন · {position === 'top' ? slotNum : slotNum + 2}</span>
              <span className="font-mono-tabular text-slate-500">
                {entry.name}
                {entry.adId ? ` · ${entry.adId}` : ''}
              </span>
            </div>

            {safeScriptSrc ? (
              <AdScriptSlot scriptUrl={safeScriptSrc} />
            ) : (
              safeHref && (
                <div className="w-full overflow-hidden rounded-lg border border-slate-800/70 bg-[#0B111E]">
                  <iframe
                    src={safeHref}
                    title={`${entry.name} বিজ্ঞাপন (ধাপ ${stepNumber}-${slotNum})`}
                    loading="eager"
                    referrerPolicy="no-referrer-when-downgrade"
                    sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                    className="h-[155px] w-full border-0 sm:h-[185px]"
                  />
                </div>
              )
            )}
          </div>
        );
      })}
    </aside>
  );
}
