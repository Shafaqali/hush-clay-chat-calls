-- Who may see a person's profile and profile photo: yourself, people you share a chat with,
-- people you have a chat request with (either direction), and people you blocked.
create or replace function public.can_view_profile(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    p_user = auth.uid()
    or exists (
      select 1 from public.conversation_members a
      join public.conversation_members b on b.conversation_id = a.conversation_id
      where a.user_id = auth.uid() and b.user_id = p_user
    )
    or exists (
      select 1 from public.contact_requests r
      where (r.sender_id = auth.uid() and r.receiver_id = p_user)
         or (r.sender_id = p_user and r.receiver_id = auth.uid())
    )
    or exists (
      select 1 from public.blocked_users bl where bl.blocker_id = auth.uid() and bl.blocked_id = p_user
    )
  );
$$;

create or replace function public.storage_can_view_avatar(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare v uuid;
begin
  begin v := split_part(p_name, '/', 1)::uuid; exception when others then return false; end;
  return public.can_view_profile(v);
end $$;

revoke all on function public.can_view_profile(uuid) from public, anon;
revoke all on function public.storage_can_view_avatar(text) from public, anon;
grant execute on function public.can_view_profile(uuid) to authenticated;
grant execute on function public.storage_can_view_avatar(text) to authenticated;

drop policy if exists "Signed-in users can view profiles" on public.profiles;
create policy "Users view related profiles" on public.profiles for select to authenticated
  using (public.can_view_profile(id));

drop policy if exists "Signed-in users view avatars" on storage.objects;
create policy "Users view related avatars" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.storage_can_view_avatar(name));
