-- Majstori.rs.ba: complete database setup for a NEW, empty Supabase project.
-- Supabase dashboard -> SQL Editor -> paste the whole file -> Run (once).
BEGIN;

CREATE TYPE public.app_role AS ENUM ('admin', 'user');

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;

CREATE POLICY "Users can read own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, slug TEXT NOT NULL UNIQUE, sort_order INTEGER NOT NULL);
GRANT SELECT ON public.categories TO anon, authenticated;
GRANT ALL ON public.categories TO service_role;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view categories" ON public.categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins can manage categories" ON public.categories FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.services (service_no INTEGER PRIMARY KEY, category_id INTEGER NOT NULL REFERENCES public.categories(id), name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, description TEXT NOT NULL);
CREATE INDEX idx_services_category ON public.services(category_id);
CREATE INDEX idx_services_slug ON public.services(slug);
GRANT SELECT ON public.services TO anon, authenticated;
GRANT ALL ON public.services TO service_role;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view services" ON public.services FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins can manage services" ON public.services FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.providers (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, viber TEXT, whatsapp TEXT, email TEXT, website TEXT, address TEXT,
  service_area TEXT, notes TEXT, photo_url TEXT, membership_expires_at TIMESTAMPTZ, deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_providers_name ON public.providers(name);
CREATE INDEX idx_providers_active ON public.providers(deleted_at, membership_expires_at);
GRANT SELECT ON public.providers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.providers TO authenticated;
GRANT ALL ON public.providers TO service_role;
ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can view active non-expired providers" ON public.providers FOR SELECT TO anon, authenticated USING (deleted_at IS NULL AND (membership_expires_at IS NULL OR membership_expires_at > now()));
CREATE POLICY "Admins can view all providers" ON public.providers FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can insert providers" ON public.providers FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update providers" ON public.providers FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete providers" ON public.providers FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.provider_services (
  provider_id TEXT NOT NULL REFERENCES public.providers(id) ON DELETE CASCADE,
  service_no INTEGER NOT NULL REFERENCES public.services(service_no) ON DELETE CASCADE,
  PRIMARY KEY (provider_id, service_no)
);
CREATE INDEX idx_provider_services_service ON public.provider_services(service_no);
GRANT SELECT ON public.provider_services TO anon, authenticated;
GRANT INSERT, DELETE ON public.provider_services TO authenticated;
GRANT ALL ON public.provider_services TO service_role;
ALTER TABLE public.provider_services ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public can view provider_services for active providers" ON public.provider_services FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM public.providers p WHERE p.id = provider_id AND p.deleted_at IS NULL AND (p.membership_expires_at IS NULL OR p.membership_expires_at > now())));
CREATE POLICY "Admins can manage provider_services" ON public.provider_services FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.provider_events (
  id BIGSERIAL PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES public.providers(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('profile_view', 'call_click')),
  session_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_provider_events_provider_date ON public.provider_events(provider_id, created_at DESC);
CREATE INDEX idx_provider_events_type_date ON public.provider_events(event_type, created_at DESC);
GRANT SELECT ON public.provider_events TO authenticated;
GRANT ALL ON public.provider_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.provider_events_id_seq TO service_role;
ALTER TABLE public.provider_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read provider_events" ON public.provider_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.admin_login_attempts (identifier TEXT PRIMARY KEY, failed_count INTEGER NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
GRANT ALL ON public.admin_login_attempts TO service_role;
ALTER TABLE public.admin_login_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view provider photos" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'provider-photos' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can upload provider photos" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'provider-photos' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update provider photos" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'provider-photos' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete provider photos" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'provider-photos' AND public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.providers ADD COLUMN provider_type TEXT NOT NULL DEFAULT 'majstor' CHECK (provider_type IN ('majstor','izvodjac','firma'));
ALTER TABLE public.providers ADD COLUMN gallery_urls TEXT[] NOT NULL DEFAULT '{}';

-- Private bucket for photos (served through /api/public/photos)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('provider-photos', 'provider-photos', false, 10485760, ARRAY['image/jpeg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO NOTHING;

-- Counts a login attempt atomically: 5 attempts, then locked for 15 minutes.
CREATE FUNCTION public.claim_login_attempt(_identifier TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.admin_login_attempts; n INTEGER;
BEGIN
  INSERT INTO public.admin_login_attempts (identifier) VALUES (_identifier) ON CONFLICT DO NOTHING;
  SELECT * INTO r FROM public.admin_login_attempts WHERE identifier = _identifier FOR UPDATE;
  IF r.locked_until > now() THEN
    RETURN jsonb_build_object('allowed', false, 'attempt', r.failed_count,
      'remaining_minutes', ceil(extract(epoch FROM r.locked_until - now()) / 60));
  END IF;
  n := CASE WHEN r.locked_until IS NULL THEN r.failed_count + 1 ELSE 1 END;
  UPDATE public.admin_login_attempts
     SET failed_count = n, updated_at = now(),
         locked_until = CASE WHEN n >= 5 THEN now() + interval '15 minutes' END
   WHERE identifier = _identifier;
  RETURN jsonb_build_object('allowed', true, 'attempt', n, 'remaining_minutes', 0);
END $$;
REVOKE ALL ON FUNCTION public.claim_login_attempt(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_login_attempt(TEXT) TO service_role;

-- Saves a provider and its services in one transaction. Runs with the caller's rights (RLS applies).
CREATE FUNCTION public.save_provider(_provider JSONB, _service_nos INTEGER[])
RETURNS TEXT LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE p public.providers;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Nemate administratorska ovlaštenja.';
  END IF;
  p := jsonb_populate_record(NULL::public.providers, _provider);

  INSERT INTO public.providers (id, name, phone, viber, whatsapp, email, website, address, service_area,
    notes, photo_url, membership_expires_at, provider_type, gallery_urls, updated_at)
  VALUES (p.id, p.name, p.phone, p.viber, p.whatsapp, p.email, p.website, p.address, p.service_area,
    p.notes, p.photo_url, p.membership_expires_at, p.provider_type, coalesce(p.gallery_urls, '{}'), now())
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name, phone = EXCLUDED.phone, viber = EXCLUDED.viber, whatsapp = EXCLUDED.whatsapp,
    email = EXCLUDED.email, website = EXCLUDED.website, address = EXCLUDED.address,
    service_area = EXCLUDED.service_area, notes = EXCLUDED.notes, photo_url = EXCLUDED.photo_url,
    membership_expires_at = EXCLUDED.membership_expires_at, provider_type = EXCLUDED.provider_type,
    gallery_urls = EXCLUDED.gallery_urls, updated_at = EXCLUDED.updated_at;

  DELETE FROM public.provider_services WHERE provider_id = p.id;
  INSERT INTO public.provider_services (provider_id, service_no)
  SELECT p.id, n FROM unnest(_service_nos) AS n;
  RETURN p.id;
END $$;
REVOKE ALL ON FUNCTION public.save_provider(JSONB, INTEGER[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_provider(JSONB, INTEGER[]) TO authenticated;

COMMIT;
