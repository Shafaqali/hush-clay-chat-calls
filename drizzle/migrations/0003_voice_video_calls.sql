create table public.calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  callee_id uuid not null references public.profiles(id) on delete cascade,
  call_type text not null default 'voice' check (call_type in ('voice', 'video')),
  status text not null default 'ringing' check (status in ('ringing', 'accepted', 'declined', 'missed', 'cancelled', 'ended')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz
);
create index calls_caller_idx on public.calls (caller_id, created_at desc);
create index calls_callee_idx on public.calls (callee_id, created_at desc);

grant select on public.calls to authenticated;
grant all on public.calls to service_role;
alter table public.calls enable row level security;
create policy "Participants view their calls" on public.calls for select to authenticated
  using (auth.uid() = caller_id or auth.uid() = callee_id);

create table public.call_signals (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.calls(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('offer', 'answer', 'ice')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index call_signals_call_idx on public.call_signals (call_id, created_at);

create or replace function public.is_call_participant(p_call uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.calls where id = p_call and auth.uid() in (caller_id, callee_id));
$$;

create or replace function public.call_is_live(p_call uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.calls where id = p_call and status in ('ringing', 'accepted') and auth.uid() in (caller_id, callee_id));
$$;

grant select, insert on public.call_signals to authenticated;
grant all on public.call_signals to service_role;
alter table public.call_signals enable row level security;
create policy "Participants read call signals" on public.call_signals for select to authenticated
  using (public.is_call_participant(call_id));
create policy "Participants send call signals" on public.call_signals for insert to authenticated
  with check (auth.uid() = sender_id and public.call_is_live(call_id));

create or replace function public.start_call(p_conversation uuid, p_type text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_other uuid;
  v_id uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_type not in ('voice', 'video') then raise exception 'Invalid call type'; end if;
  if not public.can_send_message(p_conversation) then raise exception 'You can''t call this person'; end if;
  select user_id into v_other from public.conversation_members where conversation_id = p_conversation and user_id <> me limit 1;
  if v_other is null then raise exception 'Chat not found'; end if;
  -- Close any of my own calls left ringing/open (e.g. after a crash)
  update public.calls set status = case when status = 'ringing' then 'cancelled' else 'ended' end, ended_at = now()
    where status in ('ringing', 'accepted') and (caller_id = me or callee_id = me);
  insert into public.calls (conversation_id, caller_id, callee_id, call_type)
    values (p_conversation, me, v_other, p_type) returning id into v_id;
  return v_id;
end $$;

create or replace function public.set_call_status(p_call uuid, p_status text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.calls;
  v_next text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select * into c from public.calls where id = p_call and me in (caller_id, callee_id) for update;
  if not found then raise exception 'Call not found'; end if;
  if c.status not in ('ringing', 'accepted') then return c.status; end if;

  if p_status = 'accepted' and c.status = 'ringing' and me = c.callee_id then v_next := 'accepted';
  elsif p_status = 'declined' and c.status = 'ringing' and me = c.callee_id then v_next := 'declined';
  elsif p_status = 'cancelled' and c.status = 'ringing' and me = c.caller_id then v_next := 'cancelled';
  elsif p_status = 'missed' and c.status = 'ringing' then v_next := 'missed';
  elsif p_status = 'ended' then v_next := case when c.status = 'ringing' then (case when me = c.caller_id then 'cancelled' else 'declined' end) else 'ended' end;
  else raise exception 'Invalid call change';
  end if;

  update public.calls set status = v_next,
    answered_at = case when v_next = 'accepted' then now() else answered_at end,
    ended_at = case when v_next <> 'accepted' then now() else ended_at end
    where id = p_call;
  if v_next <> 'accepted' then
    delete from public.call_signals where call_id = p_call;
  end if;
  return v_next;
end $$;

revoke all on function public.is_call_participant(uuid) from public, anon;
revoke all on function public.call_is_live(uuid) from public, anon;
revoke all on function public.start_call(uuid, text) from public, anon;
revoke all on function public.set_call_status(uuid, text) from public, anon;
grant execute on function public.is_call_participant(uuid) to authenticated;
grant execute on function public.call_is_live(uuid) to authenticated;
grant execute on function public.start_call(uuid, text) to authenticated;
grant execute on function public.set_call_status(uuid, text) to authenticated;

alter publication supabase_realtime add table public.calls;
alter publication supabase_realtime add table public.call_signals;
