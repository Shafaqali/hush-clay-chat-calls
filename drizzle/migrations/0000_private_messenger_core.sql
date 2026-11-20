
create extension if not exists pgcrypto with schema extensions;

-- ============ PROFILES ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_url text,
  bio text check (bio is null or char_length(bio) <= 160),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, bio, updated_at) on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Signed-in users can view profiles" on public.profiles for select to authenticated using (true);
create policy "Users update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- ============ USER SETTINGS ============
create table public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  disguise text not null default 'calculator' check (disguise in ('calculator','clock')),
  unlock_action text not null default 'equals' check (unlock_action in ('equals','percent')),
  app_icon text not null default 'hush' check (app_icon in ('hush','calculator','digital_clock','classic_clock')),
  theme text not null default 'system' check (theme in ('light','dark','system')),
  read_receipts boolean not null default true,
  last_seen_visible boolean not null default true,
  online_visible boolean not null default true,
  notifications_enabled boolean not null default true,
  notification_previews boolean not null default true,
  font_size text not null default 'medium' check (font_size in ('small','medium','large')),
  wallpaper text not null default 'pattern' check (wallpaper in ('pattern','plain','dusk','mint')),
  auto_download_media boolean not null default true,
  auto_lock_seconds int not null default 30 check (auto_lock_seconds between 0 and 3600),
  updated_at timestamptz not null default now()
);
grant select, update on public.user_settings to authenticated;
grant all on public.user_settings to service_role;
alter table public.user_settings enable row level security;
create policy "Users read own settings" on public.user_settings for select to authenticated using (auth.uid() = user_id);
create policy "Users update own settings" on public.user_settings for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============ PINS (no client access at all) ============
create table public.user_pins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  pin_hash text not null,
  pin_length int not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
grant all on public.user_pins to service_role;
alter table public.user_pins enable row level security;

-- ============ BLOCKS & REPORTS ============
create table public.blocked_users (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocked_users_blocked_idx on public.blocked_users (blocked_id);
grant select on public.blocked_users to authenticated;
grant all on public.blocked_users to service_role;
alter table public.blocked_users enable row level security;
create policy "Users view own blocks" on public.blocked_users for select to authenticated using (auth.uid() = blocker_id);

create table public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 60),
  details text check (details is null or char_length(details) <= 1000),
  created_at timestamptz not null default now(),
  check (reporter_id <> reported_id)
);
grant select, insert on public.user_reports to authenticated;
grant all on public.user_reports to service_role;
alter table public.user_reports enable row level security;
create policy "Users file reports" on public.user_reports for insert to authenticated with check (auth.uid() = reporter_id);
create policy "Users view own reports" on public.user_reports for select to authenticated using (auth.uid() = reporter_id);

-- ============ CONTACT REQUESTS ============
create type public.request_status as enum ('pending','accepted','declined','cancelled');
create table public.contact_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status public.request_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);
create unique index contact_requests_one_pending on public.contact_requests (least(sender_id, receiver_id), greatest(sender_id, receiver_id)) where status = 'pending';
create index contact_requests_receiver_idx on public.contact_requests (receiver_id, status, created_at desc);
create index contact_requests_sender_idx on public.contact_requests (sender_id, status, created_at desc);
grant select on public.contact_requests to authenticated;
grant all on public.contact_requests to service_role;
alter table public.contact_requests enable row level security;
create policy "Participants view their requests" on public.contact_requests for select to authenticated using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- ============ CONVERSATIONS ============
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  conversation_type text not null default 'direct' check (conversation_type in ('direct')),
  direct_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
grant select on public.conversations to authenticated;
grant all on public.conversations to service_role;
alter table public.conversations enable row level security;

create table public.conversation_members (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  delivered_at timestamptz,
  seen_at timestamptz,
  pinned boolean not null default false,
  archived boolean not null default false,
  muted boolean not null default false,
  hidden boolean not null default false,
  cleared_at timestamptz,
  unique (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);
grant select on public.conversation_members to authenticated;
grant update (pinned, archived, muted, hidden, cleared_at) on public.conversation_members to authenticated;
grant all on public.conversation_members to service_role;
alter table public.conversation_members enable row level security;

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
grant select on public.conversation_reads to authenticated;
grant all on public.conversation_reads to service_role;
alter table public.conversation_reads enable row level security;
create policy "Users read own read markers" on public.conversation_reads for select to authenticated using (auth.uid() = user_id);

-- helper functions
create or replace function public.is_conversation_member(p_conversation uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conversation_members where conversation_id = p_conversation and user_id = auth.uid());
$$;

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.blocked_users where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;

create or replace function public.direct_key(a uuid, b uuid)
returns text language sql immutable set search_path = public as $$
  select least(a::text, b::text) || ':' || greatest(a::text, b::text);
$$;

create policy "Members view conversations" on public.conversations for select to authenticated using (public.is_conversation_member(id));
create policy "Members view membership" on public.conversation_members for select to authenticated using (public.is_conversation_member(conversation_id));
create policy "Users update own membership" on public.conversation_members for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.can_send_message(p_conversation uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_conversation_member(p_conversation)
    and not exists (
      select 1 from public.conversation_members o
      where o.conversation_id = p_conversation and o.user_id <> auth.uid()
        and public.is_blocked_between(auth.uid(), o.user_id)
    );
$$;

-- ============ MESSAGES ============
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text check (content is null or char_length(content) <= 4000),
  message_type text not null default 'text' check (message_type in ('text','image','video','file','audio')),
  reply_to_id uuid references public.messages(id) on delete set null,
  forwarded boolean not null default false,
  attachment_path text,
  attachment_name text,
  attachment_size bigint,
  attachment_mime text,
  duration_ms int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index messages_conversation_created_idx on public.messages (conversation_id, created_at desc);
create index messages_sender_idx on public.messages (sender_id);
grant select, insert on public.messages to authenticated;
grant update (content, deleted_at) on public.messages to authenticated;
grant all on public.messages to service_role;
alter table public.messages enable row level security;
create policy "Members read messages" on public.messages for select to authenticated using (public.is_conversation_member(conversation_id));
create policy "Members send messages" on public.messages for insert to authenticated with check (auth.uid() = sender_id and public.can_send_message(conversation_id));
create policy "Senders edit own messages" on public.messages for update to authenticated using (auth.uid() = sender_id) with check (auth.uid() = sender_id);

create or replace function public.messages_before_write()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.edited_at := null;
    new.deleted_at := null;
    if new.message_type = 'text' and (new.content is null or char_length(trim(new.content)) = 0) then
      raise exception 'Message cannot be empty';
    end if;
    if new.attachment_path is not null and split_part(new.attachment_path, '/', 1) <> new.conversation_id::text then
      raise exception 'Invalid attachment';
    end if;
    if new.reply_to_id is not null and not exists (select 1 from public.messages where id = new.reply_to_id and conversation_id = new.conversation_id) then
      raise exception 'Invalid reply';
    end if;
    return new;
  end if;
  if old.deleted_at is not null then
    raise exception 'Message was deleted';
  end if;
  if new.deleted_at is not null then
    new.deleted_at := now();
    new.content := null;
    new.attachment_path := null;
    new.attachment_name := null;
    new.attachment_size := null;
    new.attachment_mime := null;
  elsif new.content is distinct from old.content then
    if old.message_type <> 'text' then raise exception 'Only text messages can be edited'; end if;
    if new.content is null or char_length(trim(new.content)) = 0 then raise exception 'Message cannot be empty'; end if;
    new.edited_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger messages_before_write before insert or update on public.messages for each row execute function public.messages_before_write();

create or replace function public.messages_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.conversations set last_message_at = new.created_at, updated_at = now() where id = new.conversation_id;
  update public.conversation_members set hidden = false where conversation_id = new.conversation_id and hidden = true;
  insert into public.conversation_reads (conversation_id, user_id, last_read_at) values (new.conversation_id, new.sender_id, new.created_at)
    on conflict (conversation_id, user_id) do update set last_read_at = greatest(public.conversation_reads.last_read_at, excluded.last_read_at);
  return new;
end $$;
create trigger messages_after_insert after insert on public.messages for each row execute function public.messages_after_insert();

-- ============ REACTIONS ============
create table public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index message_reactions_conversation_idx on public.message_reactions (conversation_id);
grant select, insert, update, delete on public.message_reactions to authenticated;
grant all on public.message_reactions to service_role;
alter table public.message_reactions enable row level security;
create policy "Members view reactions" on public.message_reactions for select to authenticated using (public.is_conversation_member(conversation_id));
create policy "Members add reactions" on public.message_reactions for insert to authenticated with check (
  auth.uid() = user_id and public.can_send_message(conversation_id)
  and exists (select 1 from public.messages m where m.id = message_id and m.conversation_id = message_reactions.conversation_id and m.deleted_at is null)
);
create policy "Users change own reactions" on public.message_reactions for update to authenticated using (auth.uid() = user_id) with check (
  auth.uid() = user_id and public.can_send_message(conversation_id)
  and exists (select 1 from public.messages m where m.id = message_id and m.conversation_id = message_reactions.conversation_id)
);
create policy "Users remove own reactions" on public.message_reactions for delete to authenticated using (auth.uid() = user_id);

-- ============ NOTIFICATIONS ============
create table public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  related_user_id uuid references public.profiles(id) on delete cascade,
  related_request_id uuid references public.contact_requests(id) on delete cascade,
  related_conversation_id uuid references public.conversations(id) on delete cascade,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index user_notifications_user_idx on public.user_notifications (user_id, created_at desc);
grant select, delete on public.user_notifications to authenticated;
grant update (is_read) on public.user_notifications to authenticated;
grant all on public.user_notifications to service_role;
alter table public.user_notifications enable row level security;
create policy "Users view own notifications" on public.user_notifications for select to authenticated using (auth.uid() = user_id);
create policy "Users update own notifications" on public.user_notifications for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own notifications" on public.user_notifications for delete to authenticated using (auth.uid() = user_id);

-- ============ SIGNUP TRIGGER ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_username text;
  v_name text;
begin
  v_username := lower(coalesce(new.raw_user_meta_data->>'username', ''));
  if v_username !~ '^[a-z0-9_]{3,20}$' then
    v_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 10);
  end if;
  if exists (select 1 from public.profiles where username = v_username) then
    v_username := left(v_username, 13) || '_' || substr(md5(new.id::text), 1, 6);
  end if;
  v_name := coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), v_username);
  insert into public.profiles (id, username, display_name) values (new.id, v_username, left(v_name, 60));
  insert into public.user_settings (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ============ RPCs ============
create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = public as $$
  select lower(p_username) ~ '^[a-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles where username = lower(p_username));
$$;
grant execute on function public.username_available(text) to anon, authenticated;

create or replace function public.search_users(p_query text, p_exact boolean default false)
returns table (id uuid, username text, display_name text, avatar_url text, relation text, request_id uuid, conversation_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  q text := lower(trim(both from replace(coalesce(p_query, ''), '@', '')));
begin
  if me is null then raise exception 'Not signed in'; end if;
  if char_length(q) < 2 then return; end if;
  return query
  select p.id, p.username, p.display_name, p.avatar_url,
    case
      when c.id is not null then 'contact'
      when r.sender_id = me then 'sent'
      when r.receiver_id = me then 'received'
      else 'none'
    end,
    r.id,
    c.id
  from public.profiles p
  left join public.conversations c on c.direct_key = public.direct_key(me, p.id)
  left join lateral (
    select cr.* from public.contact_requests cr
    where cr.status = 'pending' and ((cr.sender_id = me and cr.receiver_id = p.id) or (cr.sender_id = p.id and cr.receiver_id = me))
    limit 1
  ) r on true
  where p.id <> me
    and not public.is_blocked_between(me, p.id)
    and (
      case when p_exact then p.username = q
      else left(p.username, char_length(q)) = q or position(q in lower(p.display_name)) > 0
      end
    )
  order by (p.username = q) desc, p.username
  limit 25;
end $$;
grant execute on function public.search_users(text, boolean) to authenticated;

create or replace function public._accept_request(p_request uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r public.contact_requests;
  v_conv uuid;
  v_name text;
begin
  select * into r from public.contact_requests where id = p_request for update;
  update public.contact_requests set status = 'accepted', updated_at = now() where id = p_request;
  insert into public.conversations (conversation_type, direct_key)
    values ('direct', public.direct_key(r.sender_id, r.receiver_id))
    on conflict (direct_key) do update set updated_at = now()
    returning id into v_conv;
  insert into public.conversation_members (conversation_id, user_id) values (v_conv, r.sender_id), (v_conv, r.receiver_id)
    on conflict (conversation_id, user_id) do update set hidden = false;
  update public.user_notifications set is_read = true where related_request_id = p_request;
  select display_name into v_name from public.profiles where id = r.receiver_id;
  insert into public.user_notifications (user_id, type, title, body, related_user_id, related_request_id, related_conversation_id)
    values (r.sender_id, 'request_accepted', 'Request accepted', coalesce(v_name, 'Someone') || ' accepted your chat request', r.receiver_id, p_request, v_conv);
  return v_conv;
end $$;
revoke execute on function public._accept_request(uuid) from public, anon, authenticated;

create or replace function public.send_contact_request(p_receiver uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_req uuid;
  v_conv uuid;
  v_name text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_receiver = me then raise exception 'You cannot send a request to yourself'; end if;
  if not exists (select 1 from public.profiles where id = p_receiver) then raise exception 'User not found'; end if;
  if public.is_blocked_between(me, p_receiver) then raise exception 'You can''t send a request to this user'; end if;

  select id into v_conv from public.conversations where direct_key = public.direct_key(me, p_receiver);
  if v_conv is not null then
    return json_build_object('status', 'contact', 'conversation_id', v_conv);
  end if;

  select id into v_req from public.contact_requests where sender_id = p_receiver and receiver_id = me and status = 'pending' for update;
  if v_req is not null then
    v_conv := public._accept_request(v_req);
    return json_build_object('status', 'accepted', 'request_id', v_req, 'conversation_id', v_conv);
  end if;

  if exists (select 1 from public.contact_requests where sender_id = me and receiver_id = p_receiver and status = 'pending') then
    raise exception 'Request already sent';
  end if;
  if exists (select 1 from public.contact_requests where sender_id = me and receiver_id = p_receiver and status = 'declined' and updated_at > now() - interval '24 hours') then
    raise exception 'This user declined your request recently. Try again later.';
  end if;

  begin
    insert into public.contact_requests (sender_id, receiver_id) values (me, p_receiver) returning id into v_req;
  exception when unique_violation then
    raise exception 'A request between you is already pending';
  end;

  select display_name into v_name from public.profiles where id = me;
  insert into public.user_notifications (user_id, type, title, body, related_user_id, related_request_id)
    values (p_receiver, 'contact_request', 'New chat request', coalesce(v_name, 'Someone') || ' wants to chat with you', me, v_req);
  return json_build_object('status', 'sent', 'request_id', v_req);
end $$;
grant execute on function public.send_contact_request(uuid) to authenticated;

create or replace function public.respond_contact_request(p_request uuid, p_accept boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r public.contact_requests;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select * into r from public.contact_requests where id = p_request and receiver_id = me and status = 'pending' for update;
  if not found then raise exception 'Request not found'; end if;
  if p_accept then
    if public.is_blocked_between(me, r.sender_id) then raise exception 'Unblock this user first'; end if;
    return public._accept_request(p_request);
  end if;
  update public.contact_requests set status = 'declined', updated_at = now() where id = p_request;
  update public.user_notifications set is_read = true where related_request_id = p_request and user_id = me;
  return null;
end $$;
grant execute on function public.respond_contact_request(uuid, boolean) to authenticated;

create or replace function public.cancel_contact_request(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  update public.contact_requests set status = 'cancelled', updated_at = now()
    where id = p_request and sender_id = me and status = 'pending';
  if not found then raise exception 'Request not found'; end if;
  delete from public.user_notifications where related_request_id = p_request and type = 'contact_request';
end $$;
grant execute on function public.cancel_contact_request(uuid) to authenticated;

create or replace function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_user = me then raise exception 'You cannot block yourself'; end if;
  insert into public.blocked_users (blocker_id, blocked_id) values (me, p_user) on conflict do nothing;
  update public.contact_requests set status = case when sender_id = me then 'cancelled'::public.request_status else 'declined'::public.request_status end, updated_at = now()
    where status = 'pending' and ((sender_id = me and receiver_id = p_user) or (sender_id = p_user and receiver_id = me));
end $$;
grant execute on function public.block_user(uuid) to authenticated;

create or replace function public.unblock_user(p_user uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.blocked_users where blocker_id = auth.uid() and blocked_id = p_user;
$$;
grant execute on function public.unblock_user(uuid) to authenticated;

create or replace function public.get_chat_list(p_conversation uuid default null)
returns table (
  conversation_id uuid, other_id uuid, other_username text, other_display_name text, other_avatar_url text,
  other_last_seen_at timestamptz, other_delivered_at timestamptz, other_seen_at timestamptz,
  pinned boolean, archived boolean, muted boolean, hidden boolean, cleared_at timestamptz,
  last_message_id uuid, last_message_sender_id uuid, last_message_content text, last_message_type text,
  last_message_created_at timestamptz, last_message_deleted boolean,
  unread_count int, i_blocked boolean, blocked_me boolean, last_activity_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  my_receipts boolean;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select s.read_receipts into my_receipts from public.user_settings s where s.user_id = me;
  return query
  select c.id, o.user_id, p.username, p.display_name, p.avatar_url,
    p.last_seen_at, o.delivered_at,
    case when coalesce(my_receipts, true) then o.seen_at else null end,
    m.pinned, m.archived, m.muted, m.hidden, m.cleared_at,
    lm.id, lm.sender_id, lm.content, lm.message_type, lm.created_at, (lm.deleted_at is not null),
    (select count(*) from public.messages x
      where x.conversation_id = c.id and x.sender_id <> me and x.deleted_at is null
        and x.created_at > coalesce(rd.last_read_at, '-infinity'::timestamptz)
        and x.created_at > coalesce(m.cleared_at, '-infinity'::timestamptz))::int,
    exists (select 1 from public.blocked_users b where b.blocker_id = me and b.blocked_id = o.user_id),
    exists (select 1 from public.blocked_users b where b.blocker_id = o.user_id and b.blocked_id = me),
    c.last_message_at
  from public.conversation_members m
  join public.conversations c on c.id = m.conversation_id
  join public.conversation_members o on o.conversation_id = c.id and o.user_id <> me
  join public.profiles p on p.id = o.user_id
  left join public.conversation_reads rd on rd.conversation_id = c.id and rd.user_id = me
  left join lateral (
    select x.* from public.messages x
    where x.conversation_id = c.id and x.created_at > coalesce(m.cleared_at, '-infinity'::timestamptz)
    order by x.created_at desc limit 1
  ) lm on true
  where m.user_id = me and (p_conversation is null or c.id = p_conversation)
  order by m.pinned desc, c.last_message_at desc;
end $$;
grant execute on function public.get_chat_list(uuid) to authenticated;

create or replace function public.mark_conversation_read(p_conversation uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_receipts boolean;
begin
  if not public.is_conversation_member(p_conversation) then raise exception 'Not a member'; end if;
  select read_receipts into v_receipts from public.user_settings where user_id = me;
  insert into public.conversation_reads (conversation_id, user_id, last_read_at) values (p_conversation, me, now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();
  update public.conversation_members
    set delivered_at = now(), seen_at = case when coalesce(v_receipts, true) then now() else seen_at end
    where conversation_id = p_conversation and user_id = me;
end $$;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

create or replace function public.mark_all_delivered()
returns void language sql security definer set search_path = public as $$
  update public.conversation_members set delivered_at = now() where user_id = auth.uid();
$$;
grant execute on function public.mark_all_delivered() to authenticated;

create or replace function public.touch_presence()
returns void language sql security definer set search_path = public as $$
  update public.profiles p set last_seen_at = case when s.last_seen_visible then now() else null end
  from public.user_settings s where s.user_id = p.id and p.id = auth.uid();
$$;
grant execute on function public.touch_presence() to authenticated;

create or replace function public.pin_status()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'has_pin', exists (select 1 from public.user_pins where user_id = auth.uid()),
    'pin_length', (select pin_length from public.user_pins where user_id = auth.uid()),
    'locked_until', (select locked_until from public.user_pins where user_id = auth.uid() and locked_until > now())
  );
$$;
grant execute on function public.pin_status() to authenticated;

create or replace function public._register_pin_failure(p_user uuid)
returns json language plpgsql security definer set search_path = public as $$
declare r public.user_pins;
begin
  update public.user_pins set failed_attempts = failed_attempts + 1,
    locked_until = case when failed_attempts + 1 >= 5 then now() + (interval '30 seconds' * power(2, least(failed_attempts + 1 - 5, 6))) else null end,
    updated_at = now()
    where user_id = p_user returning * into r;
  return json_build_object('ok', false, 'reason', case when r.locked_until is not null then 'locked' else 'wrong' end,
    'attempts_left', greatest(0, 5 - r.failed_attempts), 'locked_until', r.locked_until);
end $$;
revoke execute on function public._register_pin_failure(uuid) from public, anon, authenticated;

create or replace function public.verify_pin(p_pin text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  me uuid := auth.uid();
  r public.user_pins;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select * into r from public.user_pins where user_id = me for update;
  if not found then return json_build_object('ok', false, 'reason', 'no_pin'); end if;
  if r.locked_until is not null and r.locked_until > now() then
    return json_build_object('ok', false, 'reason', 'locked', 'locked_until', r.locked_until);
  end if;
  if p_pin ~ '^[0-9]{4,8}$' and extensions.crypt(p_pin, r.pin_hash) = r.pin_hash then
    update public.user_pins set failed_attempts = 0, locked_until = null, updated_at = now() where user_id = me;
    return json_build_object('ok', true);
  end if;
  return public._register_pin_failure(me);
end $$;
grant execute on function public.verify_pin(text) to authenticated;

create or replace function public.set_pin(p_new text, p_current text default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  me uuid := auth.uid();
  r public.user_pins;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_new !~ '^[0-9]{4,8}$' then return json_build_object('ok', false, 'reason', 'invalid'); end if;
  select * into r from public.user_pins where user_id = me for update;
  if found then
    if r.locked_until is not null and r.locked_until > now() then
      return json_build_object('ok', false, 'reason', 'locked', 'locked_until', r.locked_until);
    end if;
    if p_current is null or extensions.crypt(p_current, r.pin_hash) <> r.pin_hash then
      return public._register_pin_failure(me);
    end if;
  end if;
  insert into public.user_pins (user_id, pin_hash, pin_length, failed_attempts, locked_until, updated_at)
    values (me, extensions.crypt(p_new, extensions.gen_salt('bf', 10)), char_length(p_new), 0, null, now())
    on conflict (user_id) do update set pin_hash = excluded.pin_hash, pin_length = excluded.pin_length,
      failed_attempts = 0, locked_until = null, updated_at = now();
  return json_build_object('ok', true);
end $$;
grant execute on function public.set_pin(text, text) to authenticated;

create or replace function public.admin_reset_pin(p_user uuid, p_new text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_new !~ '^[0-9]{4,8}$' then raise exception 'PIN must be 4 to 8 digits'; end if;
  insert into public.user_pins (user_id, pin_hash, pin_length, failed_attempts, locked_until, updated_at)
    values (p_user, extensions.crypt(p_new, extensions.gen_salt('bf', 10)), char_length(p_new), 0, null, now())
    on conflict (user_id) do update set pin_hash = excluded.pin_hash, pin_length = excluded.pin_length,
      failed_attempts = 0, locked_until = null, updated_at = now();
end $$;
revoke execute on function public.admin_reset_pin(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_reset_pin(uuid, text) to service_role;

-- ============ STORAGE POLICIES ============
create or replace function public.storage_conversation_member(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  begin v := split_part(p_name, '/', 1)::uuid; exception when others then return false; end;
  return public.is_conversation_member(v);
end $$;
create or replace function public.storage_can_send(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  begin v := split_part(p_name, '/', 1)::uuid; exception when others then return false; end;
  return public.can_send_message(v);
end $$;

create policy "Members read chat media" on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and public.storage_conversation_member(name));
create policy "Members upload chat media" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and public.storage_can_send(name));
create policy "Signed-in users view avatars" on storage.objects for select to authenticated
  using (bucket_id = 'avatars');
create policy "Users upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);
create policy "Users delete own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

-- ============ REALTIME ============
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.message_reactions;
alter publication supabase_realtime add table public.conversation_members;
alter publication supabase_realtime add table public.contact_requests;
alter publication supabase_realtime add table public.user_notifications;
