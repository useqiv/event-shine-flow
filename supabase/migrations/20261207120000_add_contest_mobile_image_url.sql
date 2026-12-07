-- Optional mobile-optimized contest banner (falls back to image_url on public pages)
ALTER TABLE public.contests
ADD COLUMN IF NOT EXISTS mobile_image_url text;

COMMENT ON COLUMN public.contests.mobile_image_url IS
  'Optional contest banner image optimized for mobile viewports; falls back to image_url when null';
