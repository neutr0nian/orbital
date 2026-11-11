import { BrandHomeLink } from "@/components/brand-home-link";
import { OrbitalLoader } from "@/components/loading";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { accessApi, type Access } from "./api";

export function useAccess() {
  return useQuery({
    queryKey: ["platform-access"],
    queryFn: () => accessApi<Access>("/access"),
    refetchInterval: 30_000,
    retry: false,
  });
}
export function AccessGate({ children }: { children: ReactNode }) {
  const access = useAccess();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const expiresAt =
      access.data?.kind === "guest" && access.data.expiresAt
        ? new Date(access.data.expiresAt).getTime()
        : null;
    if (expiresAt === null || !Number.isFinite(expiresAt)) return;
    let timer: ReturnType<typeof setTimeout>;
    const checkExpiry = () => {
      clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      if (expiresAt > current)
        timer = setTimeout(
          checkExpiry,
          Math.min(expiresAt - current + 1, 2_147_483_647),
        );
    };
    const onVisibility = () => {
      if (!document.hidden) checkExpiry();
    };
    checkExpiry();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [access.data?.kind, access.data?.expiresAt]);
  const cache = useQueryClient();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (data.get("newPassword") !== data.get("confirmPassword")) {
      setError("The passwords don’t match.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await accessApi("/access/password", "POST", {
        currentPassword: data.get("currentPassword"),
        newPassword: data.get("newPassword"),
      });
      await cache.invalidateQueries({ queryKey: ["platform-access"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update password.");
    } finally {
      setPending(false);
    }
  }
  const expired =
    access.data?.disabled ||
    (access.data?.kind === "guest" &&
      access.data.expiresAt &&
      new Date(access.data.expiresAt).getTime() <= now);
  if (access.isPending)
    return (
      <main className="flex min-h-svh items-center justify-center">
        <OrbitalLoader label="Checking access" />
      </main>
    );
  if (!access.error && !expired && !access.data?.requiresPasswordChange)
    return children;
  return (
    <main className="flex min-h-svh flex-col bg-background">
      <header className="p-6">
        <BrandHomeLink />
      </header>
      <div className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>
              {access.error
                ? "Unable to check access"
                : expired
                  ? "Your guest access has ended"
                  : "Make this account yours"}
            </CardTitle>
            <CardDescription>
              {access.error
                ? "Please retry to continue."
                : expired
                  ? "Your work is saved. Contact the Orbital team to request more time."
                  : "Replace your temporary password before entering Orbital."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {access.error ? (
              <Button onClick={() => void access.refetch()}>Try again</Button>
            ) : !expired ? (
              <form className="space-y-4" onSubmit={changePassword}>
                <Field>
                  <FieldLabel htmlFor="temporary-password">
                    Temporary password
                  </FieldLabel>
                  <Input
                    id="temporary-password"
                    name="currentPassword"
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={128}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="new-password">New password</FieldLabel>
                  <Input
                    id="new-password"
                    name="newPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="confirm-password">
                    Confirm password
                  </FieldLabel>
                  <Input
                    id="confirm-password"
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                  />
                </Field>
                {error && (
                  <p role="alert" className="type-body text-destructive">
                    {error}
                  </p>
                )}
                <Button className="w-full" disabled={pending}>
                  {pending ? "Saving…" : "Set password"}
                </Button>
              </form>
            ) : (
              <Button variant="outline" render={<Link to="/welcome" />}>
                Back to Orbital
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() =>
                void authClient.signOut().then(() => location.assign("/login"))
              }
            >
              Log out
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
