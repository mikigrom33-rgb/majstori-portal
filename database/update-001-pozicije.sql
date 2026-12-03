-- Positions (1-10) of providers inside each service. Run ONCE in the Supabase SQL Editor, after setup.sql.
-- Existing data is kept; every existing link starts as "Bez isticanja" (NULL).
BEGIN;

ALTER TABLE public.provider_services
  ADD COLUMN "position" SMALLINT CHECK ("position" BETWEEN 1 AND 10);

-- Two providers can never hold the same position in the same service.
CREATE UNIQUE INDEX uq_provider_services_position
  ON public.provider_services (service_no, "position") WHERE "position" IS NOT NULL;

GRANT UPDATE ("position") ON public.provider_services TO authenticated;

DROP FUNCTION public.save_provider(JSONB, INTEGER[]);

CREATE FUNCTION public.save_provider(_provider JSONB, _service_nos INTEGER[], _positions JSONB DEFAULT '[]')
RETURNS TEXT LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  p public.providers;
  c RECORD;
  holder_id TEXT;
  holder_name TEXT;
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

  -- Only removed services are deleted, so positions on the other services stay as they are.
  DELETE FROM public.provider_services WHERE provider_id = p.id AND service_no <> ALL (_service_nos);
  INSERT INTO public.provider_services (provider_id, service_no)
  SELECT p.id, n FROM unnest(_service_nos) AS n
  ON CONFLICT (provider_id, service_no) DO NOTHING;

  -- _positions holds only the changes: [{"service_no":45,"position":1,"replace_id":null}]
  FOR c IN
    SELECT * FROM jsonb_to_recordset(_positions) AS x(service_no INTEGER, "position" SMALLINT, replace_id TEXT)
    WHERE x.service_no = ANY (_service_nos)
    ORDER BY x.service_no
  LOOP
    PERFORM pg_advisory_xact_lock(7001, c.service_no); -- one change per service at a time

    IF c."position" IS NOT NULL THEN
      holder_id := NULL;
      SELECT ps.provider_id, pr.name INTO holder_id, holder_name
        FROM public.provider_services ps JOIN public.providers pr ON pr.id = ps.provider_id
       WHERE ps.service_no = c.service_no AND ps."position" = c."position" AND ps.provider_id <> p.id;

      IF holder_id IS NOT NULL THEN
        IF holder_id IS DISTINCT FROM c.replace_id THEN
          RAISE EXCEPTION '%. mjesto za uslugu % već zauzima: %. Izmjene nisu sačuvane.',
            c."position", lpad(c.service_no::text, greatest(2, length(c.service_no::text)), '0'), holder_name;
        END IF;
        UPDATE public.provider_services SET "position" = NULL
         WHERE provider_id = holder_id AND service_no = c.service_no;
      END IF;
    END IF;

    UPDATE public.provider_services SET "position" = c."position"
     WHERE provider_id = p.id AND service_no = c.service_no;
  END LOOP;

  RETURN p.id;
END $$;
REVOKE ALL ON FUNCTION public.save_provider(JSONB, INTEGER[], JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_provider(JSONB, INTEGER[], JSONB) TO authenticated;

COMMIT;
