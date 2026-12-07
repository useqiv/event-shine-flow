-- Follow/unfollow for contests, events, and campaigns
CREATE TABLE public.entity_follows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('contest', 'event', 'campaign')),
  entity_id UUID NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(user_id, entity_type, entity_id)
);

CREATE INDEX idx_entity_follows_user ON public.entity_follows(user_id);
CREATE INDEX idx_entity_follows_entity ON public.entity_follows(entity_type, entity_id);

ALTER TABLE public.entity_follows ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own follows"
ON public.entity_follows FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own follows"
ON public.entity_follows FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own follows"
ON public.entity_follows FOR DELETE
USING (auth.uid() = user_id);

-- Allow public read of follow counts (aggregate-friendly)
CREATE POLICY "Anyone can view follows for counts"
ON public.entity_follows FOR SELECT
USING (true);
