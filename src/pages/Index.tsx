import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import InvestmentCalculator from "@/components/InvestmentCalculator";
import { SEO } from "@/components/SEO";
import { Wallet } from "lucide-react";

const FEATURES = [
  {
    title: "Goal forecast",
    body: "For each goal, the chance you reach it by its date. It simulates your months up to the deadline using your average income and spending over the last 90 days.",
  },
  {
    title: "What to change",
    body: "If a goal looks unlikely, you see how much more per month would cover the gap.",
  },
  {
    title: "Spending limits",
    body: "Monthly, weekly and daily limits that leave room for your goals, checked against what you have spent so far this month.",
  },
  {
    title: "Accounts and investments",
    body: "Enter checking, savings, brokerage and cash balances yourself or import transactions from a CSV. Stock and crypto prices come from Yahoo Finance.",
  },
];

const Index = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (session) navigate("/dashboard");
        else setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [navigate]);

  if (loading) {
    return (
      <div role="status" className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="See the chance you reach your savings goal"
        description="Track your accounts and goals, and see the chance you reach each goal by its date, based on your recent income and spending."
        canonicalUrl="/"
      />

      <header className="border-b border-border">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 min-w-0" aria-label="MyFinanceTracker home">
            <span className="w-9 h-9 shrink-0 rounded-lg bg-primary flex items-center justify-center">
              <Wallet className="h-5 w-5 text-primary-foreground" aria-hidden="true" />
            </span>
            <span className="hidden sm:inline font-semibold text-lg truncate">MyFinanceTracker</span>
          </Link>
          <nav className="flex items-center gap-2 shrink-0">
            <Button variant="ghost" size="sm" asChild>
              <Link to="/auth">Sign in</Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/auth">Create account</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <section className="max-w-3xl mx-auto px-4 sm:px-6 pt-16 pb-12 sm:pt-24 text-center space-y-6">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-foreground">
            See the chance you reach your savings goal
          </h1>
          <p className="text-lg text-muted-foreground">
            Add your accounts and transactions, set a goal with a date, and MyFinanceTracker shows how likely you are
            to get there and how much more a month would close the gap.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button size="lg" asChild>
              <Link to="/auth">Create a free account</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#calculator">Try the growth calculator</a>
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">Free, no card required.</p>
        </section>

        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
          <h2 className="sr-only">Features</h2>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <div key={feature.title}>
                <dt className="font-semibold text-foreground">{feature.title}</dt>
                <dd className="mt-1 text-muted-foreground">{feature.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="calculator" className="max-w-4xl mx-auto px-4 sm:px-6 py-12 scroll-mt-4">
          <div className="mb-6">
            <h2 className="text-2xl font-bold">Investment growth calculator</h2>
            <p className="text-muted-foreground">No account needed. Estimates use a fixed yearly return; real returns vary.</p>
          </div>
          <InvestmentCalculator />
        </section>
      </main>

      <footer className="border-t border-border mt-12">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row gap-3 justify-between text-sm text-muted-foreground">
          <p>© {new Date().getFullYear()} MyFinanceTracker. Forecasts are estimates, not financial advice.</p>
          <a className="underline underline-offset-4 hover:text-foreground" href="/learn/budgeting.html">
            Budgeting guides
          </a>
        </div>
      </footer>
    </div>
  );
};

export default Index;
