"use client";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** 発行したパスワード設定リンク（この画面でしか表示しない。本人にメールや LINE で伝えてもらう） */
export function SetupLink({ url, who }: { url: string; who: string }) {
  return (
    <div role="status" className="grid gap-2 rounded-lg border border-brand/40 bg-brand/5 p-4 text-sm">
      <p className="font-medium">{who}のパスワード設定リンクを発行しました</p>
      <p className="text-keep text-muted-foreground">
        このリンクはこの画面でしか表示されません。コピーして本人にメールや LINE で送ってください。本人がリンクを開いてパスワードを決めると、ログインできるようになります（7日間有効・1回限り）。
      </p>
      <div className="flex gap-2">
        <Input readOnly value={url} aria-label="パスワード設定リンク" onFocus={(e) => e.currentTarget.select()} className="tabular" />
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            toast.success("コピーしました");
          }}
        >
          <Copy aria-hidden />コピー
        </Button>
      </div>
    </div>
  );
}
