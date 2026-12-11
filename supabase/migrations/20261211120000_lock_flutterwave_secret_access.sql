-- Stop anonymous and signed-in users from reading Flutterwave secrets.
-- Payment edge functions use the service role, which keeps access.
-- Admin bank-detail screens still decrypt through an admin check.

CREATE OR REPLACE FUNCTION public.encrypt_sensitive_platform_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  sensitive_keys text[] := ARRAY[
    'flutterwave_secret_key',
    'flutterwave_public_key',
    'flutterwave_webhook_secret',
    'flutterwave_encryption_key'
  ];
BEGIN
  IF NEW.setting_key = ANY(sensitive_keys) THEN
    IF NEW.setting_value IS NOT NULL AND NEW.setting_value NOT LIKE '%****%' THEN
      NEW.encrypted_value := public.encrypt_banking_data(NEW.setting_value);
      IF LENGTH(NEW.setting_value) > 12 THEN
        NEW.setting_value := LEFT(NEW.setting_value, 8) || '****' || RIGHT(NEW.setting_value, 4);
      ELSE
        NEW.setting_value := '********';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Encrypt the two secrets that were still stored in plain text.
-- Abort if the decrypted value changes, so checkout and webhooks keep the same keys.
CREATE TEMP TABLE _fw_lock_hashes (setting_key text PRIMARY KEY, value_hash text);

INSERT INTO _fw_lock_hashes (setting_key, value_hash)
SELECT keys.setting_key, md5(coalesce(public.get_decrypted_platform_setting(keys.setting_key), ''))
FROM (VALUES
  ('flutterwave_webhook_secret'),
  ('flutterwave_encryption_key'),
  ('flutterwave_secret_key'),
  ('flutterwave_public_key')
) AS keys(setting_key);

UPDATE public.platform_settings
SET setting_value = setting_value
WHERE setting_key IN ('flutterwave_webhook_secret', 'flutterwave_encryption_key')
  AND setting_value IS NOT NULL
  AND setting_value NOT LIKE '%****%';

CREATE OR REPLACE FUNCTION public.decrypt_banking_data(encrypted_data bytea)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  v_key text;
  v_role text;
BEGIN
  IF encrypted_data IS NULL THEN
    RETURN NULL;
  END IF;

  -- service_role: payment functions. Empty role: triggers and SQL run as the owner.
  -- authenticated admins: organization bank-detail screens.
  v_role := coalesce(auth.role(), '');
  IF v_role = 'anon'
     OR (v_role = 'authenticated' AND NOT coalesce(public.has_role(auth.uid(), 'admin'), false)) THEN
    RETURN NULL;
  END IF;

  v_key := public.get_encryption_key();
  IF v_key IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN pgp_sym_decrypt(encrypted_data, v_key);
EXCEPTION
  WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.get_decrypted_platform_setting(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_encryption_key() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.encrypt_banking_data(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decrypt_banking_data(bytea) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_decrypted_platform_setting(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_encryption_key() TO service_role;
GRANT EXECUTE ON FUNCTION public.encrypt_banking_data(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.decrypt_banking_data(bytea) TO service_role;
GRANT EXECUTE ON FUNCTION public.decrypt_banking_data(bytea) TO authenticated;

DO $$
DECLARE
  changed_key text;
BEGIN
  SELECT h.setting_key INTO changed_key
  FROM _fw_lock_hashes h
  WHERE md5(coalesce(public.get_decrypted_platform_setting(h.setting_key), '')) IS DISTINCT FROM h.value_hash
     OR coalesce(public.get_decrypted_platform_setting(h.setting_key), '') = ''
  LIMIT 1;

  IF changed_key IS NOT NULL THEN
    RAISE EXCEPTION 'flutterwave setting % no longer decrypts to the same value', changed_key;
  END IF;
END;
$$;

DROP TABLE _fw_lock_hashes;
