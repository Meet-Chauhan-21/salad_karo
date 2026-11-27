import React, { useState } from 'react';
import { ChevronRight, Megaphone, X } from 'lucide-react';
import { useStoreSettings } from '@/hooks/useStoreSettings';
import { SmartLink } from '@/components/store/Banners';

const KEY = 'sk_announcement_closed';

/** Thin strip above the header (Admin → Home page → Announcement). Dismissed per session. */
const AnnouncementBar: React.FC = () => {
  const { settings } = useStoreSettings();
  const a = settings.announcement;
  const [closed, setClosed] = useState(() => {
    try { return sessionStorage.getItem(KEY) === a?.text; } catch { return false; }
  });

  if (!a?.enabled || !a.text || closed) return null;

  const close = () => {
    try { sessionStorage.setItem(KEY, a.text); } catch { /* ignore */ }
    setClosed(true);
  };

  return (
    <div className="relative bg-ink-900 text-white">
      <SmartLink to={a.link} className="container-page flex min-h-[36px] items-center justify-center gap-2 py-1.5 pr-10 text-center text-[13px] font-semibold">
        <Megaphone className="h-4 w-4 shrink-0 text-brand-400" />
        <span className="line-clamp-2">{a.text}</span>
        {a.link && <ChevronRight className="h-4 w-4 shrink-0" />}
      </SmartLink>
      <button onClick={close} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close announcement">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export default AnnouncementBar;
