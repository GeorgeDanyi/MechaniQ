alter table public.appointments
add column if not exists assigned_to text;

drop policy if exists "appointments_assigned_to_own_data" on public.appointments;
create policy "appointments_assigned_to_own_data"
on public.appointments
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
