"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Loader2, UserRoundCheck, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { inviteMember, reissueMemberLink, setMemberActive } from "@/lib/actions/accounts";
import { inviteMemberSchema, type InviteMemberInput } from "@/lib/validation/accounts";
import { SetupLink } from "./setup-link";

export function InviteMemberForm({ staff }: { staff: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [issued, setIssued] = useState<{ url: string; who: string } | null>(null);
  const form = useForm<InviteMemberInput>({
    resolver: zodResolver(inviteMemberSchema), defaultValues: { displayName: "", email: "", role: "staff", staffId: "" },
  });
  const errors = form.formState.errors;
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await inviteMember(values);
      if (!result.ok) {
        toast.error(result.error);
        for (const [key, message] of Object.entries(result.fieldErrors ?? {})) form.setError(key as keyof InviteMemberInput, { message });
        return;
      }
      if (result.data.setupUrl) setIssued({ url: result.data.setupUrl, who: `${values.displayName}さん` });
      else toast.success(`${values.displayName}さんを追加しました。今お使いのパスワードでログインできます`);
      form.reset();
      router.refresh();
    }),
  );
  return (
    <div className="grid gap-4">
      <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2" noValidate>
        <Field label="名前" htmlFor="displayName" required error={errors.displayName?.message}>
          <Input id="displayName" aria-invalid={!!errors.displayName} {...form.register("displayName")} />
        </Field>
        <Field label="メールアドレス" htmlFor="inviteEmail" required hint="ログインに使います" error={errors.email?.message}>
          <Input id="inviteEmail" type="email" aria-invalid={!!errors.email} {...form.register("email")} />
        </Field>
        <Field label="役割" htmlFor="role" error={errors.role?.message}>
          <NativeSelect id="role" {...form.register("role")}>
            <option value="staff">スタッフ（自分の担当の予約だけ）</option>
            <option value="manager">マネージャー（予約・顧客の管理）</option>
            <option value="owner">オーナー（売上・設定を含むすべて）</option>
          </NativeSelect>
        </Field>
        <Field label="スタッフ管理の担当者と結び付ける" htmlFor="staffId" hint="スタッフの「自分の予約」の判定に使います" error={errors.staffId?.message}>
          <NativeSelect id="staffId" {...form.register("staffId")}>
            <option value="">結び付けない</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </NativeSelect>
        </Field>
        <div className="md:col-span-2">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            招待する
          </Button>
        </div>
      </form>
      {issued && <SetupLink url={issued.url} who={issued.who} />}
    </div>
  );
}

export function MemberActions({ memberId, name, active }: { memberId: string; name: string; active: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [issued, setIssued] = useState<string | null>(null);
  return (
    <div className="grid justify-items-end gap-2">
      <div className="flex justify-end gap-1">
        {active && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => startTransition(async () => {
            const result = await reissueMemberLink(memberId);
            if (!result.ok) return void toast.error(result.error);
            setIssued(result.data.setupUrl);
          })}>
            <KeyRound aria-hidden />設定リンク
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => startTransition(async () => {
          if (active && !window.confirm(`${name}さんのログインを止めますか？（あとで再開できます）`)) return;
          const result = await setMemberActive(memberId, !active);
          if (!result.ok) return void toast.error(result.error);
          toast.success(result.message);
          router.refresh();
        })}>
          {active ? <><UserRoundX aria-hidden />停止</> : <><UserRoundCheck aria-hidden />再開</>}
        </Button>
      </div>
      {issued && <div className="w-[min(32rem,80vw)] text-left"><SetupLink url={issued} who={`${name}さん`} /></div>}
    </div>
  );
}
