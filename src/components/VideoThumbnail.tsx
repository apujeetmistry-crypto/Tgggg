import { useState } from 'react';
import { Film } from 'lucide-react';

interface VideoThumbnailProps {
  src?: string;
  title: string;
  className?: string;
}

export function VideoThumbnail({ src, title, className = '' }: VideoThumbnailProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-slate-900 via-[#111b2e] to-slate-950 text-slate-400 ${className}`}
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700/70 bg-slate-800/60 text-emerald-400">
          <Film className="h-7 w-7" />
        </div>
        <span className="mt-3 max-w-[85%] truncate px-4 text-center text-xs font-medium text-slate-400">
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
