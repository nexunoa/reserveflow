import { z } from "zod";

/** パスワード：10〜72文字（bcrypt が扱えるのは72バイトまで） */
export const passwordSchema = z.string()
  .min(10, "10文字以上で入力してください")
  .refine((v) => new TextEncoder().encode(v).length <= 72, "長すぎます（半角72文字まで）");

export const setupPasswordSchema = z.object({
  password: passwordSchema,
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "確認用のパスワードが一致しません" });
export type SetupPasswordInput = z.infer<typeof setupPasswordSchema>;

export const changePasswordSchema = z.object({
  current: z.string().min(1, "今のパスワードを入力してください").max(200),
  password: passwordSchema,
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "確認用のパスワードが一致しません" });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const inviteMemberSchema = z.object({
  displayName: z.string().trim().min(1, "名前を入力してください").max(60),
  email: z.email("メールアドレスの形式で入力してください").max(254),
  role: z.enum(["owner", "manager", "staff"]),
  staffId: z.union([z.uuid(), z.literal("")]).optional(),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const INDUSTRY_VALUES = ["beauty_salon", "nail_salon", "chiropractic", "personal_gym", "school", "rental_space", "other"] as const;

export const newCustomerSchema = z.object({
  organizationName: z.string().trim().min(1, "会社・お店の名前を入力してください").max(100),
  locationName: z.string().trim().min(1, "店舗名を入力してください").max(100),
  slug: z.string().trim().toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/, "半角の英小文字・数字・ハイフンで3〜50文字（例：hair-salon-wakayama）")
    .refine((v) => !v.startsWith("demo-"), "demo- で始まる名前は使えません"),
  industry: z.enum(INDUSTRY_VALUES),
  ownerName: z.string().trim().min(1, "オーナーの名前を入力してください").max(60),
  ownerEmail: z.email("メールアドレスの形式で入力してください").max(254),
  trialDays: z.number({ error: "数字で入力してください" }).int().min(1, "1日以上").max(90, "90日まで"),
});
export type NewCustomerInput = z.infer<typeof newCustomerSchema>;

export const PLAN_STATUSES = ["trial", "active", "suspended", "cancelled"] as const;
export const PLAN_STATUS_LABELS: Record<(typeof PLAN_STATUSES)[number], string> = {
  trial: "お試し中",
  active: "契約中",
  suspended: "停止中",
  cancelled: "解約",
};
