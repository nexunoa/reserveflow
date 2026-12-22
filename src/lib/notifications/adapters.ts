import "server-only";
import { serverEnv } from "@/lib/env";

/**
 * 通知の送信手段。メールサービスを替えるときはこの形の実装を追加して pickAdapter で選ぶ。
 */
export type OutgoingMessage = { to: string; subject: string; text: string; fromName?: string | null; replyTo?: string | null };
export type SendResult = { status: "sent" | "demo" | "failed"; provider: string; error?: string };
export interface NotificationAdapter {
  readonly name: string;
  send(message: OutgoingMessage): Promise<SendResult>;
}

/** 送信しない（内容は通知管理の画面で確認できる） */
export const demoAdapter: NotificationAdapter = {
  name: "demo",
  async send() {
    return { status: "demo", provider: "demo" };
  },
};

/** Resend（https://resend.com）の HTTP API。RESEND_API_KEY と NOTIFY_FROM_EMAIL があるときだけ使う */
export function resendAdapter(apiKey: string, from: string): NotificationAdapter {
  return {
    name: "resend",
    async send(message) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
          body: JSON.stringify({
            from: senderAddress(from, message.fromName),
            to: [message.to],
            subject: message.subject,
            text: message.text,
            ...(message.replyTo ? { reply_to: [message.replyTo] } : {}),
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) return { status: "failed", provider: "resend", error: `HTTP ${res.status}` };
        return { status: "sent", provider: "resend" };
      } catch (e) {
        return { status: "failed", provider: "resend", error: e instanceof Error ? e.name : "送信エラー" };
      }
    },
  };
}

/**
 * 差出人。NOTIFY_FROM_EMAIL がアドレスだけ（例：noreply@example.com）なら、店舗名を表示名に付ける。
 * 「名前 <アドレス>」の形で設定されていれば、そのまま使う。
 */
export function senderAddress(from: string, name?: string | null): string {
  if (from.includes("<") || !name) return from;
  const safe = name.replace(/["\\<>\r\n]/g, "").trim().slice(0, 60);
  return safe ? `"${safe}" <${from}>` : from;
}

/** デモ・見本の企業は架空の宛先なので、設定があっても送信しない */
export function pickAdapter(org: { isDemo: boolean; isShowcase: boolean }): NotificationAdapter {
  if (org.isDemo || org.isShowcase) return demoAdapter;
  const key = serverEnv.resendApiKey;
  const from = serverEnv.notifyFromEmail;
  return key && from ? resendAdapter(key, from) : demoAdapter;
}

export function emailConfigured(): boolean {
  return !!(serverEnv.resendApiKey && serverEnv.notifyFromEmail);
}
