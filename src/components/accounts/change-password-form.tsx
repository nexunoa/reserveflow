"use client";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { changePassword } from "@/lib/actions/accounts";
import { changePasswordSchema, type ChangePasswordInput } from "@/lib/validation/accounts";

export function ChangePasswordForm() {
  const [pending, startTransition] = useTransition();
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema), defaultValues: { current: "", password: "", confirm: "" },
  });
  const errors = form.formState.errors;
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await changePassword(values);
      if (!result.ok) {
        form.setError("root", { message: result.error });
        return;
      }
      toast.success(result.message);
      form.reset();
    }),
  );
  return (
    <Card>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Field label="今のパスワード" htmlFor="current" error={errors.current?.message}>
            <Input id="current" type="password" autoComplete="current-password" aria-invalid={!!errors.current} {...form.register("current")} />
          </Field>
          <Field label="新しいパスワード" htmlFor="password" hint="10文字以上" error={errors.password?.message}>
            <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...form.register("password")} />
          </Field>
          <Field label="新しいパスワード（確認）" htmlFor="confirm" error={errors.confirm?.message}>
            <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...form.register("confirm")} />
          </Field>
          {errors.root && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-strong">{errors.root.message}</p>}
          <div>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              変更する
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
