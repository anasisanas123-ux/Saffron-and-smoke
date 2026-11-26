-- =============================================================
-- Cameras managed from the dashboard (Staff → Cameras).
-- Run once in Supabase → SQL Editor (safe to run again).
-- The camera PC (vision/table_watcher.py) downloads this config
-- through /api/vision/config; browsers never see the RTSP URLs
-- unless the user is an admin.
-- =============================================================

create table if not exists public.cameras (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null,
  brand                 text not null default 'other' check (brand in ('hikvision', 'dahua', 'other', 'webcam', 'file')),
  source                text not null,                       -- RTSP URL (may contain the camera password), webcam index or file path
  enabled               boolean not null default true,
  zones                 jsonb not null default '[]'::jsonb,  -- [{ "table_id": uuid, "polygon": [[x,y],...] }], x/y in 0..1 of the image
  frame_width           int,
  frame_height          int,
  status                text not null default 'unknown' check (status in ('unknown', 'online', 'offline')),
  status_message        text not null default '',
  last_seen             timestamptz,
  snapshot_at           timestamptz,
  snapshot_requested_at timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

drop trigger if exists cameras_touch on public.cameras;
create trigger cameras_touch before update on public.cameras
  for each row execute function public.touch_updated_at();

-- One row of detection settings + "is the camera PC connected" info
create table if not exists public.vision_settings (
  id                  int primary key default 1 check (id = 1),
  free_after_seconds  int  not null default 90  check (free_after_seconds between 5 and 1800),
  occupied_min_frames int  not null default 4   check (occupied_min_frames between 1 and 10),
  confidence          real not null default 0.35 check (confidence between 0.1 and 0.9),
  detect_leftovers    boolean not null default true,
  agent_last_seen     timestamptz,
  agent_info          text not null default '',
  updated_at          timestamptz not null default now()
);
insert into public.vision_settings (id) values (1) on conflict (id) do nothing;

alter table public.cameras         enable row level security;
alter table public.vision_settings enable row level security;

drop policy if exists "cameras admin" on public.cameras;
create policy "cameras admin" on public.cameras for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "vision settings admin" on public.vision_settings;
create policy "vision settings admin" on public.vision_settings for all using (public.is_admin()) with check (public.is_admin());

-- Private bucket for camera snapshots (used to draw table zones). No public
-- policies: only the server (service role) reads/writes it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('camera-snapshots', 'camera-snapshots', false, 5242880)
on conflict (id) do nothing;
