import { BrandHomeLink } from "@/components/brand-home-link";
import "@/components/entrance.css";
import { OrbitalLoader } from "@/components/loading";
import { OrbitalBackground } from "@/components/orbital-background";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { accessApi } from "@/features/access/api";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";

const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "The email or password is incorrect.",
  USER_ALREADY_EXISTS:
    "Unable to create an account with this email. Try logging in.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    "Unable to create an account with this email. Try logging in.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters for your password.",
  PASSWORD_TOO_LONG: "Use no more than 128 characters for your password.",
  TOO_MANY_REQUESTS: "Too many attempts. Please wait a moment and try again.",
};
export function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const navigate = useNavigate();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [pending, setPending] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const firstName = String(data.get("firstName") ?? "").trim();
    const lastName = String(data.get("lastName") ?? "").trim();

    if (signup && (!firstName || !lastName)) {
      setError("Enter your first and last name.");
      return;
    }
    setPending(true);
    setError("");
    try {
      if (signup) {
        await accessApi("/waitlist", "POST", {
          firstName,
          lastName,
          email,
          company: String(data.get("company") ?? "").trim(),
          reason: String(data.get("reason") ?? "").trim(),
        });
        setJoined(true);
        return;
      }
      const result = await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(
          result.error.status === 429
            ? messages.TOO_MANY_REQUESTS
            : (messages[result.error.code ?? ""] ??
                (signup
                  ? "Unable to create your account. Please try again."
                  : "Unable to log in. Check your details and try again.")),
        );
        return;
      }
      await authClient.getSession({ fetchOptions: { cache: "no-store" } });
      await navigate({ to: "/" });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "We couldn't connect. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }
  if (sessionPending)
    return (
      <AuthLayout>
        <OrbitalLoader className="size-9" label="Loading account" />
      </AuthLayout>
    );
  if (session) return <Navigate to="/" replace />;
  return (
    <AuthLayout>
      <div
        key={signup ? "signup" : "login"}
        className="orbital-enter w-full max-w-sm space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="type-section-title">
                {signup
                  ? joined
                    ? "You’re on the list."
                    : "Join the waitlist"
                  : "Log in"}
              </h1>
            </CardTitle>
            <CardDescription className="type-body">
              {signup
                ? joined
                  ? "Thanks for your interest in Orbital."
                  : "We’re opening Orbital to a small group of teams. Tell us a little about yourself."
                : "Enter your email and password to continue."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {signup && joined ? (
              <div role="status" className="space-y-3 py-2">
                <p className="type-body text-muted-foreground">
                  Your request is saved for the Orbital team to review. Access
                  is invitation-only while we’re building.
                </p>
                <p className="type-caption text-muted-foreground">
                  No account has been created yet.
                </p>
              </div>
            ) : (
              <form
                onSubmit={submit}
                aria-label={signup ? "Join waitlist" : "Log in"}
                aria-busy={pending}
              >
                <fieldset disabled={pending} className="space-y-4">
                  {signup && (
                    <div className="grid grid-cols-2 gap-3">
                      <Field>
                        <FieldLabel htmlFor="firstName">First name</FieldLabel>
                        <Input
                          id="firstName"
                          name="firstName"
                          autoComplete="given-name"
                          required
                          maxLength={80}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="lastName">Last name</FieldLabel>
                        <Input
                          id="lastName"
                          name="lastName"
                          autoComplete="family-name"
                          required
                          maxLength={80}
                        />
                      </Field>
                    </div>
                  )}
                  <Field>
                    <FieldLabel htmlFor="email">Email</FieldLabel>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                      aria-describedby={
                        signup ? "waitlist-email-description" : undefined
                      }
                    />
                    {signup && (
                      <FieldDescription id="waitlist-email-description">
                        Your details are used by the Orbital team to review
                        early access requests.
                      </FieldDescription>
                    )}
                  </Field>
                  {signup ? (
                    <>
                      <Field>
                        <FieldLabel htmlFor="company">
                          Company{" "}
                          <span className="text-muted-foreground font-normal">
                            (optional)
                          </span>
                        </FieldLabel>
                        <Input
                          id="company"
                          name="company"
                          autoComplete="organization"
                          maxLength={160}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="reason">
                          What would you like to build?{" "}
                          <span className="font-normal text-muted-foreground">
                            (optional)
                          </span>
                        </FieldLabel>
                        <Textarea
                          id="reason"
                          name="reason"
                          maxLength={2000}
                          rows={3}
                        />
                        <FieldDescription>
                          We review requests before creating an account. Joining
                          does not grant immediate access.
                        </FieldDescription>
                      </Field>
                    </>
                  ) : (
                    <Field>
                      <FieldLabel htmlFor="password">Password</FieldLabel>
                      <Input
                        id="password"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        required
                        maxLength={128}
                      />
                    </Field>
                  )}
                  {error && (
                    <p role="alert" className="type-body text-destructive">
                      {error}
                    </p>
                  )}
                  <Button type="submit" className="w-full">
                    {pending && <OrbitalLoader className="size-4" />}
                    {pending
                      ? signup
                        ? "Joining…"
                        : "Logging in…"
                      : signup
                        ? "Join waitlist"
                        : "Log in"}
                  </Button>
                </fieldset>
              </form>
            )}
          </CardContent>
          <CardFooter className="justify-center">
            <p className="type-body text-muted-foreground">
              {signup ? "Already have an account?" : "Want early access?"}{" "}
              <Link
                className="text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                to={signup ? "/login" : "/signup"}
              >
                {signup ? "Log in" : "Join the waitlist"}
              </Link>
            </p>
          </CardFooter>
        </Card>
      </div>
    </AuthLayout>
  );
}

function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative isolate flex min-h-svh flex-col bg-background text-foreground">
      <OrbitalBackground placement="bottom-left" />
      <header className="relative z-10 flex h-20 shrink-0 items-center px-6 sm:px-10">
        <BrandHomeLink />
      </header>
      <div className="relative z-10 flex flex-1 items-center justify-center px-6 pt-4 pb-8">
        {children}
      </div>
    </main>
  );
}
