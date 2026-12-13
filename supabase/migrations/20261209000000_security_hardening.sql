-- Security hardening (audit 2026-12-09).
-- 1. Transactions/goals may only point at accounts/goals the caller owns, and the
--    SECURITY DEFINER balance/goal triggers only touch rows of the same user.
-- 2. Referral rewards can no longer be self-granted from the client; referrals are
--    claimed through claim_referral(), referral codes through get_or_create_referral_code().
-- 3. Atomic account-to-account transfers. Every SECURITY DEFINER function pins search_path.

-- ---------------------------------------------------------------------------
-- 1. Ownership checks on foreign keys
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.owns_account(p_account_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_account_id IS NULL
      OR EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = p_account_id AND a.user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.owns_goal(p_goal_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_goal_id IS NULL
      OR EXISTS (SELECT 1 FROM public.goals g WHERE g.id = p_goal_id AND g.user_id = auth.uid());
$$;

REVOKE EXECUTE ON FUNCTION public.owns_account(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.owns_goal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_account(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owns_goal(uuid) TO authenticated;

DROP POLICY IF EXISTS "Users can create own transactions" ON public.transactions;
DROP POLICY IF EXISTS "Users can update own transactions" ON public.transactions;
CREATE POLICY "Users can create own transactions" ON public.transactions
  FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.owns_account(account_id) AND public.owns_goal(goal_id));
CREATE POLICY "Users can update own transactions" ON public.transactions
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND public.owns_account(account_id) AND public.owns_goal(goal_id));

DROP POLICY IF EXISTS "Users can create own goals" ON public.goals;
DROP POLICY IF EXISTS "Users can update own goals" ON public.goals;
CREATE POLICY "Users can create own goals" ON public.goals
  FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.owns_account(account_id));
CREATE POLICY "Users can update own goals" ON public.goals
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND public.owns_account(account_id));

-- Other tables whose UPDATE policy lacked WITH CHECK: a user could move a row to another user_id.
DROP POLICY IF EXISTS "Users can update own accounts" ON public.accounts;
CREATE POLICY "Users can update own accounts" ON public.accounts
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own investments" ON public.investments;
CREATE POLICY "Users can update own investments" ON public.investments
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own recommendations" ON public.recommendations;
CREATE POLICY "Users can update own recommendations" ON public.recommendations
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Defence in depth: the triggers only ever touch rows that belong to the transaction's user.
CREATE OR REPLACE FUNCTION public.update_account_balance_from_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_amount NUMERIC := 0;
  new_amount NUMERIC := 0;
BEGIN
  IF TG_OP = 'DELETE' THEN
    old_amount := CASE WHEN OLD.type = 'income' THEN -OLD.amount ELSE OLD.amount END;
    UPDATE public.accounts SET balance = balance + old_amount
    WHERE id = OLD.account_id AND user_id = OLD.user_id;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    old_amount := CASE WHEN OLD.type = 'income' THEN -OLD.amount ELSE OLD.amount END;
    new_amount := CASE WHEN NEW.type = 'income' THEN NEW.amount ELSE -NEW.amount END;
    IF OLD.account_id IS DISTINCT FROM NEW.account_id THEN
      -- Moving a transaction between accounts: revert on the old one, apply on the new one.
      UPDATE public.accounts SET balance = balance + old_amount
      WHERE id = OLD.account_id AND user_id = OLD.user_id;
      UPDATE public.accounts SET balance = balance + new_amount
      WHERE id = NEW.account_id AND user_id = NEW.user_id;
    ELSE
      UPDATE public.accounts SET balance = balance + old_amount + new_amount
      WHERE id = NEW.account_id AND user_id = NEW.user_id;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    new_amount := CASE WHEN NEW.type = 'income' THEN NEW.amount ELSE -NEW.amount END;
    UPDATE public.accounts SET balance = balance + new_amount
    WHERE id = NEW.account_id AND user_id = NEW.user_id;
    RETURN NEW;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_goal_with_account_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_total_balance NUMERIC;
BEGIN
  UPDATE public.goals
  SET current_amount = NEW.balance
  WHERE account_id = NEW.id AND user_id = NEW.user_id;

  SELECT COALESCE(SUM(balance), 0) INTO user_total_balance
  FROM public.accounts
  WHERE user_id = NEW.user_id;

  UPDATE public.goals
  SET current_amount = user_total_balance
  WHERE user_id = NEW.user_id AND account_id IS NULL;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Referrals and rewards
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create their own referral codes" ON referrals;
DROP POLICY IF EXISTS "Users can update their own referrals" ON referrals;
DROP POLICY IF EXISTS "System can insert rewards" ON user_rewards;
DROP POLICY IF EXISTS "Users can update their own rewards" ON user_rewards;
DROP POLICY IF EXISTS "Users can insert their own referral code" ON user_referral_codes;

CREATE OR REPLACE FUNCTION public.handle_completed_referral()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  referral_count integer;
  reward_description_text text;
BEGIN
  IF NEW.status = 'completed' AND (OLD.status = 'pending' OR OLD.status IS NULL) THEN
    SELECT COUNT(*) INTO referral_count
    FROM referrals
    WHERE referrer_id = NEW.referrer_id AND status = 'completed';

    reward_description_text := CASE referral_count
      WHEN 1 THEN 'Custom Themes Unlocked - Access to 6 premium color schemes!'
      WHEN 3 THEN 'Advanced Analytics + Data Export Unlocked - You''ve referred 3 friends!'
      WHEN 5 THEN 'All Advanced Features Unlocked Forever - Amazing work referring 5+ friends!'
      ELSE NULL
    END;

    IF reward_description_text IS NOT NULL THEN
      INSERT INTO user_rewards (user_id, reward_type, reward_description, expires_at)
      VALUES (NEW.referrer_id, 'feature_unlock', reward_description_text, NULL)
      ON CONFLICT DO NOTHING;

      UPDATE referrals
      SET reward_granted = true, completed_at = COALESCE(NEW.completed_at, now())
      WHERE id = NEW.id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_and_complete_referral()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE referrals
  SET referred_user_id = NEW.id, status = 'completed', completed_at = now()
  WHERE referred_email = NEW.email
    AND status = 'pending'
    AND referred_user_id IS NULL
    AND referrer_id <> NEW.id;
  RETURN NEW;
END;
$$;

-- Old signature took any user id; replace with one that only acts for the caller.
DROP FUNCTION IF EXISTS public.get_or_create_referral_code(uuid);

CREATE OR REPLACE FUNCTION public.get_or_create_referral_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_code text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT referral_code INTO v_code FROM user_referral_codes WHERE user_id = v_user;
  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  LOOP
    v_code := upper(substring(md5(gen_random_uuid()::text) FROM 1 FOR 8));
    BEGIN
      INSERT INTO user_referral_codes (user_id, referral_code) VALUES (v_user, v_code);
      RETURN v_code;
    EXCEPTION WHEN unique_violation THEN
      -- Code collision: retry. A concurrent insert for the same user returns that row.
      SELECT referral_code INTO v_code FROM user_referral_codes WHERE user_id = v_user;
      IF v_code IS NOT NULL THEN
        RETURN v_code;
      END IF;
    END;
  END LOOP;
END;
$$;

-- Called by the newly signed-up user. Records one referral per referred user and lets
-- the existing UPDATE trigger grant the referrer's milestone reward.
CREATE OR REPLACE FUNCTION public.claim_referral(p_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_referrer uuid;
  v_id uuid;
  v_email text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT user_id INTO v_referrer
  FROM user_referral_codes
  WHERE referral_code = upper(trim(p_code));

  IF v_referrer IS NULL OR v_referrer = v_user THEN
    RETURN false;
  END IF;

  IF EXISTS (SELECT 1 FROM referrals WHERE referred_user_id = v_user) THEN
    RETURN false;
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_user;

  INSERT INTO referrals (referrer_id, referred_user_id, referral_code, referred_email, status)
  VALUES (v_referrer, v_user, upper(trim(p_code)), v_email, 'pending')
  RETURNING id INTO v_id;

  UPDATE referrals SET status = 'completed', completed_at = now() WHERE id = v_id;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_or_create_referral_code() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_referral(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_referral_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_referral(text) TO authenticated;

-- Trigger functions are never called directly.
REVOKE EXECUTE ON FUNCTION public.handle_completed_referral() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_and_complete_referral() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Atomic transfer between two of the caller's accounts
-- ---------------------------------------------------------------------------
-- The client used to write two absolute balances in separate requests: a failure in
-- between lost money, and concurrent edits overwrote each other.
CREATE OR REPLACE FUNCTION public.transfer_between_accounts(p_from uuid, p_to uuid, p_amount numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_from_balance numeric;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 999999999 THEN
    RAISE EXCEPTION 'Transfer amount must be positive' USING ERRCODE = '22023';
  END IF;
  IF p_from = p_to THEN
    RAISE EXCEPTION 'Choose two different accounts' USING ERRCODE = '22023';
  END IF;

  -- Lock both rows in a fixed order to avoid deadlocks between opposite transfers.
  PERFORM 1 FROM accounts WHERE id IN (p_from, p_to) AND user_id = v_user ORDER BY id FOR UPDATE;

  SELECT balance INTO v_from_balance FROM accounts WHERE id = p_from AND user_id = v_user;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM accounts WHERE id = p_to AND user_id = v_user) THEN
    RAISE EXCEPTION 'Account not found' USING ERRCODE = '42501';
  END IF;
  IF v_from_balance < p_amount THEN
    RAISE EXCEPTION 'Insufficient funds in source account' USING ERRCODE = '22023';
  END IF;

  UPDATE accounts SET balance = balance - p_amount WHERE id = p_from AND user_id = v_user;
  UPDATE accounts SET balance = balance + p_amount WHERE id = p_to AND user_id = v_user;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.transfer_between_accounts(uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_between_accounts(uuid, uuid, numeric) TO authenticated;
