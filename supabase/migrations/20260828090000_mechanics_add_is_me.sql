alter table public.mechanics
add column if not exists is_me boolean not null default false;
