"use client";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Field } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { completeSetup } from "@/lib/actions/accounts";
import { setupPasswordSchema, type SetupPasswordInput } from "@/lib/validation/accounts";

export function SetupForm({ token }: { token: string }) {
  const [pending, startTransition] = useTransition();
  const form = useForm<SetupPasswordInput>({ resolver: zodResolver(setupPasswordSchema), defaultValues: { password: "", confirm: "" } });
  const errors = form.formState.errors;
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await completeSetup(token, values);
      if (result && !result.ok) form.setError("root", { message: result.error });
    }),
  );
  return (
    <form onSubmit={onSubmit} className="mt-5 grid gap-4" noValidate>
      <Field label="新しいパスワード" htmlFor="password" hint="10文字以上。ほかのサービスと同じものは避けてください" error={errors.password?.message}>
        <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...form.register("password")} />
      </Field>
      <Field label="新しいパスワード（確認）" htmlFor="confirm" error={errors.confirm?.message}>
        <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...form.register("confirm")} />
      </Field>
      {errors.root && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-strong">{errors.root.message}</p>}
      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        設定してログイン
      </Button>
    </form>
  );
}
