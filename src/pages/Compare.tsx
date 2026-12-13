import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import { getProbabilityTextClass } from "@/lib/probability";

// Public page for a shared result: /compare?probability=NN. No sign-in required.
const Compare = () => {
  const [searchParams] = useSearchParams();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSignedIn(Boolean(session)));
  }, []);

  const raw = searchParams.get("probability");
  const parsed = raw !== null && /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
  const sharedProbability = parsed >= 0 && parsed <= 100 ? parsed : null;

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <SEO
        title="Shared goal forecast"
        description="A friend shared the chance they reach their savings goal, calculated by MyFinanceTracker."
        canonicalUrl="/compare"
      />
      <Card className="w-full max-w-md">
        <CardContent className="pt-8 space-y-6 text-center">
          {sharedProbability !== null ? (
            <>
              <p className="text-sm text-muted-foreground">A friend shared their goal forecast</p>
              <p className={`text-6xl font-bold tabular-nums ${getProbabilityTextClass(sharedProbability)}`}>
                {sharedProbability}%
              </p>
              <p className="text-muted-foreground">
                chance of reaching their savings goal by its date, based on their recent income and spending.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">This link doesn't include a valid forecast.</p>
          )}

          <Button asChild size="lg" className="w-full">
            <Link to={signedIn ? "/dashboard" : "/auth"}>
              {signedIn ? "See your own forecast" : "Create a free account to see yours"}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
};

export default Compare;
