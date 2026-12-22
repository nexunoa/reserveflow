import { Clock3 } from "lucide-react";
import { formatDateLong } from "@/lib/format";

/** お試し中であることと、期限を常に表示する */
export function TrialBanner({ endsAt, timezone, now }: { endsAt: Date; timezone: string; now: Date }) {
  const days = Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / 86_400_000));
  return (
    <div className="flex items-center gap-2 bg-info-soft px-4 py-1.5 text-xs text-info-strong sm:px-6">
      <Clock3 className="size-3.5 shrink-0" aria-hidden />
      <p className="text-keep">
        お試し期間中です（あと{days}日・{formatDateLong(endsAt, timezone)}まで）。期間が終わると管理画面と予約ページの受付が止まります。続けてご利用になる場合は、提供元までご連絡ください。
      </p>
    </div>
  );
}
