
CREATE TABLE public.status_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text,
  media_path text,
  bg_color text NOT NULL DEFAULT 'jade',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.status_updates TO authenticated;
GRANT ALL ON public.status_updates TO service_role;

ALTER TABLE public.status_updates ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_view_status(p_owner uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_owner = auth.uid()
     OR EXISTS (
       SELECT 1 FROM public.contact_requests r
       WHERE r.status = 'accepted'
         AND ((r.sender_id = auth.uid() AND r.receiver_id = p_owner)
           OR (r.receiver_id = auth.uid() AND r.sender_id = p_owner))
     )
$$;

CREATE POLICY "Contacts view statuses"
  ON public.status_updates FOR SELECT TO authenticated
  USING (public.can_view_status(user_id) AND expires_at > now());

CREATE POLICY "Users post own statuses"
  ON public.status_updates FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own statuses"
  ON public.status_updates FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE public.status_views (
  status_id uuid NOT NULL REFERENCES public.status_updates(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (status_id, viewer_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.status_views TO authenticated;
GRANT ALL ON public.status_views TO service_role;

ALTER TABLE public.status_views ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owner and viewer read views"
  ON public.status_views FOR SELECT TO authenticated
  USING (auth.uid() = viewer_id OR EXISTS (
    SELECT 1 FROM public.status_updates s WHERE s.id = status_id AND s.user_id = auth.uid()
  ));

CREATE POLICY "Contacts mark views"
  ON public.status_views FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = viewer_id AND EXISTS (
    SELECT 1 FROM public.status_updates s
    WHERE s.id = status_id AND s.user_id <> auth.uid() AND public.can_view_status(s.user_id) AND s.expires_at > now()
  ));

-- Storage policies for the private "statuses" bucket (path: <owner>/<file>)
CREATE POLICY "Status owner uploads"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'statuses' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Status owner deletes"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'statuses' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Contacts view status media"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'statuses' AND public.can_view_status(((storage.foldername(name))[1])::uuid));
