import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const STORED_CODE_KEY = "referralCode";

// Claims the referral a new user signed up with (from signup metadata or the ?ref= link
// stored on this device). The server ignores self-referrals and repeat claims.
export async function claimPendingReferral(user: User | null) {
  if (!user) return;
  const code = (user.user_metadata?.referral_code as string | undefined) || localStorage.getItem(STORED_CODE_KEY);
  const doneKey = `mft:referral-claimed:${user.id}`;
  if (!code || localStorage.getItem(doneKey)) return;

  const { error } = await supabase.rpc("claim_referral", { p_code: code });
  if (!error) {
    localStorage.setItem(doneKey, "1");
    localStorage.removeItem(STORED_CODE_KEY);
  }
}
