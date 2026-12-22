-- ReserveFlow：有料提供のための追加（契約の状態・お試し期限、ログインの初期設定リンク、運営者のログイン）
--
--   * organizations.plan_status … trial（お試し）/ active（契約中）/ suspended（停止）/ cancelled（解約）
--     既存の企業（デモ・見本）は active のまま。お客さまの企業は運営者の画面で trial として作る
--   * お試し期限（trial_ends_at）を過ぎた trial と、suspended・cancelled の企業は、管理画面と公開予約を止める
--     （止まっている間も、オーナーは全データの書き出しだけはできる）
--   * app_private.setup_tokens … パスワードを設定するための1回限りのリンク（招待・再設定）。DB には SHA-256 だけを保存する
--   * app_private.operator_sessions … 運営者（Nexunoa）の画面のログイン。こちらも SHA-256 だけを保存する

alter table public.organizations
  add column plan_status text not null default 'active' check (plan_status in ('trial', 'active', 'suspended', 'cancelled')),
  add column trial_ends_at timestamptz,
  add column contact_email text check (contact_email is null or contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column operator_note text not null default '' check (char_length(operator_note) <= 1000),
  add constraint organizations_trial_check check (plan_status <> 'trial' or trial_ends_at is not null);

-- 企業を使える状態か（お試し期限内か契約中）。アプリの画面・公開予約・通知で共通に使う
create or replace function public.organization_usable(p_status text, p_trial_ends_at timestamptz) returns boolean
language sql stable parallel safe set search_path = '' as $$
  select p_status = 'active' or (p_status = 'trial' and p_trial_ends_at > now())
$$;

create table app_private.setup_tokens (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('invite', 'reset')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index setup_tokens_user_idx on app_private.setup_tokens (user_id);

create table app_private.operator_sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
