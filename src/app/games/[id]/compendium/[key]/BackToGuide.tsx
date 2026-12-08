'use client';
// "Back to the guide" on an item page opened from a guide: goes back in history when the reader came
// straight from it (same scroll place), otherwise opens the guide.
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function BackToGuide({ guideId, title }: { guideId: string; title: string }) {
  const router = useRouter();
  return (
    <Link
      className="backguide"
      href={`/guides/${guideId}`}
      onClick={(e) => {
        if (sessionStorage.getItem('wm:from-guide') !== guideId || history.length < 2) return;
        e.preventDefault();
        sessionStorage.removeItem('wm:from-guide');
        router.back();
      }}
    >
      ← Back to {title}
    </Link>
  );
}
