-- Alternative card gateway (Bachs). The active gateway is chosen in
-- Admin → Platform Settings → Payments. Existing Flutterwave secrets stay encrypted.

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
    'flutterwave_encryption_key',
    'bachs_secret_key',
    'bachs_webhook_secret'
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

INSERT INTO public.platform_settings (setting_key, setting_value, setting_type, category, description)
VALUES (
  'active_card_gateway',
  'flutterwave',
  'string',
  'payment',
  'Card checkout processor used for votes, tickets, donations, forms, and wallet funding: flutterwave or bachs'
)
ON CONFLICT (setting_key) DO NOTHING;
