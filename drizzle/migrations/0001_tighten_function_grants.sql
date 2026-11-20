
-- Nobody signed out may call app functions except the username availability check used on sign-up.
revoke execute on function public.is_conversation_member(uuid) from public, anon;
revoke execute on function public.is_blocked_between(uuid, uuid) from public, anon;
revoke execute on function public.can_send_message(uuid) from public, anon;
revoke execute on function public.storage_conversation_member(text) from public, anon;
revoke execute on function public.storage_can_send(text) from public, anon;
revoke execute on function public.search_users(text, boolean) from public, anon;
revoke execute on function public.send_contact_request(uuid) from public, anon;
revoke execute on function public.respond_contact_request(uuid, boolean) from public, anon;
revoke execute on function public.cancel_contact_request(uuid) from public, anon;
revoke execute on function public.block_user(uuid) from public, anon;
revoke execute on function public.unblock_user(uuid) from public, anon;
revoke execute on function public.get_chat_list(uuid) from public, anon;
revoke execute on function public.mark_conversation_read(uuid) from public, anon;
revoke execute on function public.mark_all_delivered() from public, anon;
revoke execute on function public.touch_presence() from public, anon;
revoke execute on function public.pin_status() from public, anon;
revoke execute on function public.verify_pin(text) from public, anon;
revoke execute on function public.set_pin(text, text) from public, anon;
-- Trigger-only functions: no direct calls from the app at all.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.messages_after_insert() from public, anon, authenticated;
revoke execute on function public._accept_request(uuid) from public, anon, authenticated;
revoke execute on function public._register_pin_failure(uuid) from public, anon, authenticated;
revoke execute on function public.admin_reset_pin(uuid, text) from public, anon, authenticated;
grant execute on function public.is_conversation_member(uuid), public.is_blocked_between(uuid, uuid), public.can_send_message(uuid),
  public.storage_conversation_member(text), public.storage_can_send(text) to authenticated;
