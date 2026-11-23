CREATE OR REPLACE FUNCTION public.can_view_status(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT auth.uid() IS NOT NULL AND (p_owner = auth.uid() OR (
 NOT public.is_blocked_between(auth.uid(), p_owner) AND EXISTS (
 SELECT 1 FROM public.contact_requests r WHERE r.status = 'accepted'
 AND ((r.sender_id = auth.uid() AND r.receiver_id = p_owner) OR (r.receiver_id = auth.uid() AND r.sender_id = p_owner)))))
$$;
REVOKE ALL ON FUNCTION public.can_view_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_status(uuid) TO authenticated, service_role;
CREATE FUNCTION public.validate_status_update() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 NEW.caption := nullif(btrim(NEW.caption), '');
 IF NEW.caption IS NULL AND NEW.media_path IS NULL THEN RAISE EXCEPTION 'Add text or a photo'; END IF;
 IF length(NEW.caption) > 300 THEN RAISE EXCEPTION 'Status text is too long'; END IF;
 IF NEW.media_path IS NOT NULL AND split_part(NEW.media_path, '/', 1) <> NEW.user_id::text THEN RAISE EXCEPTION 'Invalid status photo'; END IF;
 NEW.created_at := now();
 NEW.expires_at := now() + interval '24 hours';
 RETURN NEW;
END $$;
CREATE TRIGGER validate_status_before_insert BEFORE INSERT ON public.status_updates FOR EACH ROW EXECUTE FUNCTION public.validate_status_update();
ALTER POLICY "Contacts view status media" ON storage.objects USING (
 bucket_id = 'statuses' AND EXISTS (
 SELECT 1 FROM public.status_updates s WHERE s.media_path = name AND s.expires_at > now() AND public.can_view_status(s.user_id))
);
CREATE INDEX status_updates_owner_expiry ON public.status_updates(user_id, expires_at);
