"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Download, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { SetupLink } from "@/components/accounts/setup-link";
import { Field } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { createCustomer, operatorLogin, reissueOwnerLink, updateOperatorNote, updatePlan } from "@/lib/actions/operator";
import { INDUSTRIES } from "@/lib/domain/industry";
import { newCustomerSchema, type NewCustomerInput } from "@/lib/validation/accounts";

export function OperatorLoginForm() {
  const [pending, startTransition] = useTransition();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-5 grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await operatorLogin(password);
          if (result && !result.ok) setError(result.error);
        });
      }}
    >
      <Field label="運営者のパスワード" htmlFor="operatorPassword">
        <Input id="operatorPassword" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-strong">{error}</p>}
      <Button type="submit" disabled={pending || !password}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        ログイン
      </Button>
    </form>
  );
}

export function NewCustomerForm({ trialDays }: { trialDays: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [issued, setIssued] = useState<{ url: string; who: string } | null>(null);
  const form = useForm<NewCustomerInput>({
    resolver: zodResolver(newCustomerSchema),
    defaultValues: { organizationName: "", locationName: "", slug: "", industry: "beauty_salon", ownerName: "", ownerEmail: "", trialDays },
  });
  const errors = form.formState.errors;
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await createCustomer(values);
      if (!result.ok) {
        toast.error(result.error);
        for (const [key, message] of Object.entries(result.fieldErrors ?? {})) form.setError(key as keyof NewCustomerInput, { message });
        return;
      }
      setIssued({ url: result.data.setupUrl, who: `${values.organizationName}（${values.ownerName}さん）` });
      form.reset();
      router.refresh();
    }),
  );
  return (
    <div className="grid gap-4">
      <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2" noValidate>
        <Field label="会社・お店の名前" htmlFor="organizationName" required error={errors.organizationName?.message}>
          <Input id="organizationName" {...form.register("organizationName")} />
        </Field>
        <Field label="店舗名" htmlFor="locationName" required hint="予約ページ・お客様へのメールに出ます" error={errors.locationName?.message}>
          <Input id="locationName" {...form.register("locationName")} />
        </Field>
        <Field label="予約ページの URL の名前" htmlFor="slug" required hint="/book/〇〇 の部分。半角英小文字・数字・ハイフン" error={errors.slug?.message}>
          <Input id="slug" autoCapitalize="none" {...form.register("slug")} />
        </Field>
        <Field label="業種" htmlFor="industry" error={errors.industry?.message}>
          <NativeSelect id="industry" {...form.register("industry")}>
            {Object.entries(INDUSTRIES).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </NativeSelect>
        </Field>
        <Field label="オーナーの名前" htmlFor="ownerName" required error={errors.ownerName?.message}>
          <Input id="ownerName" {...form.register("ownerName")} />
        </Field>
        <Field label="オーナーのメールアドレス" htmlFor="ownerEmail" required hint="ログインに使います" error={errors.ownerEmail?.message}>
          <Input id="ownerEmail" type="email" {...form.register("ownerEmail")} />
        </Field>
        <Field label="お試しの日数" htmlFor="trialDays" error={errors.trialDays?.message}>
          <Input id="trialDays" type="number" min={1} max={90} {...form.register("trialDays", { valueAsNumber: true })} />
        </Field>
        <div className="flex items-end">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            お試しで作る
          </Button>
        </div>
      </form>
      {issued && <SetupLink url={issued.url} who={issued.who} />}
    </div>
  );
}

export function CustomerActions({ id, name, status, note }: { id: string; name: string; status: string; note: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [issued, setIssued] = useState<string | null>(null);
  const [memo, setMemo] = useState(note);
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, confirmText?: string) =>
    startTransition(async () => {
      if (confirmText && !window.confirm(confirmText)) return;
      const result = await fn();
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.message ?? "更新しました");
      router.refresh();
    });
  return (
    <div className="grid min-w-64 gap-2">
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => updatePlan(id, "trial", 7))}>お試し +7日</Button>
        {status !== "active" && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => updatePlan(id, "active"), `${name} を「契約中」にしますか？`)}>契約中にする</Button>
        )}
        {status !== "suspended" && (
          <Button size="sm" variant="outline" disabled={pending}
            onClick={() => run(() => updatePlan(id, "suspended"), `${name} を停止しますか？管理画面と予約ページの受付が止まります（データは残ります）。`)}>停止</Button>
        )}
        {status !== "cancelled" && (
          <Button size="sm" variant="outline" disabled={pending}
            onClick={() => run(() => updatePlan(id, "cancelled"), `${name} を解約にしますか？管理画面と予約ページの受付が止まります（データは残ります）。`)}>解約</Button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" asChild>
          <a href={`/operator/export/${id}`} download><Download aria-hidden />全データ（ZIP）</a>
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => startTransition(async () => {
          const result = await reissueOwnerLink(id);
          if (!result.ok) return void toast.error(result.error);
          setIssued(result.data.setupUrl);
        })}>
          <KeyRound aria-hidden />オーナーの設定リンク
        </Button>
      </div>
      <div className="flex gap-1">
        <Textarea aria-label={`${name} のメモ`} placeholder="メモ（請求・連絡の記録など。運営者だけが見る）" value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} className="text-xs" />
        <Button size="sm" variant="ghost" disabled={pending || memo === note} onClick={() => run(() => updateOperatorNote(id, memo))}>保存</Button>
      </div>
      {issued && <SetupLink url={issued} who="オーナー" />}
    </div>
  );
}
