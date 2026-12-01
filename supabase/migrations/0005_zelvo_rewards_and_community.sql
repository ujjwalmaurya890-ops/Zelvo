-- ==============================================================================
-- ZELVO — Migration 0005: ZELVO Rewards Ledger & Community Trust
-- ==============================================================================

-- 1. Immutable Reward Ledger (prevents duplicate issuance & unauthorized edits)
CREATE TABLE IF NOT EXISTS public.reward_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  points_delta INTEGER NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('order_cashback', 'referral', 'redemption', 'bonus')),
  reference_id UUID,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, source_type, reference_id)
);
CREATE INDEX IF NOT EXISTS idx_reward_ledger_user ON public.reward_ledger (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referred_user_id UUID UNIQUE NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL,
  rewarded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Transactional server-side reward issuance
CREATE OR REPLACE FUNCTION public.award_zelvo_order_points(
  p_user_id UUID,
  p_order_id UUID,
  p_points INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_points <= 0 THEN
    RETURN;
  END IF;

  INSERT INTO public.reward_ledger (user_id, points_delta, source_type, reference_id, description)
  VALUES (p_user_id, p_points, 'order_cashback', p_order_id, 'ZELVO order reward points')
  ON CONFLICT (user_id, source_type, reference_id) DO NOTHING;

  IF FOUND THEN
    UPDATE public.profiles
    SET loyalty_points = loyalty_points + p_points,
        updated_at = NOW()
    WHERE user_id = p_user_id;
  END IF;
END;
$$;

-- 2. ZELVO Community & Trust (Q&A, Merchant Replies, Review Moderation)
CREATE TABLE IF NOT EXISTS public.product_qna (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT,
  answered_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.review_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID UNIQUE NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  reply_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.review_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  reporter_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (review_id, reporter_user_id)
);

ALTER TABLE public.reward_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own reward ledger" ON public.reward_ledger
  FOR SELECT USING (user_id = auth.uid() OR public.has_app_role('super_admin'));

ALTER TABLE public.product_qna ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read product QnA" ON public.product_qna
  FOR SELECT USING (TRUE);
CREATE POLICY "Authenticated users ask questions" ON public.product_qna
  FOR INSERT WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.review_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read review replies" ON public.review_replies
  FOR SELECT USING (TRUE);
CREATE POLICY "Merchants reply to own reviews" ON public.review_replies
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.merchants m WHERE m.id = merchant_id AND m.owner_user_id = auth.uid())
  );

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own referrals" ON public.referrals
  FOR SELECT USING (referrer_user_id = auth.uid() OR referred_user_id = auth.uid() OR public.has_app_role('super_admin'));

ALTER TABLE public.review_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users create own review reports" ON public.review_reports
  FOR INSERT WITH CHECK (auth.uid() = reporter_user_id);
CREATE POLICY "Super admins manage review reports" ON public.review_reports
  FOR ALL USING (public.has_app_role('super_admin'));
