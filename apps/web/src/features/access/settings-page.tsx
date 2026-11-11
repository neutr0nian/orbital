import { LoadingSkeleton, OrbitalLoader } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { orbitalAvatars } from "@teamspace/shared";
import { useState, type FormEvent } from "react";

import { useAccess } from "./access-gate";
import { accessApi } from "./api";
type Profile = { name: string; image: string | null; email: string };
export default function SettingsPage() {
  const profile = useQuery({
    queryKey: ["settings"],
    queryFn: () => accessApi<Profile>("/settings"),
  });
  const access = useAccess();
  const guest = access.data?.kind === "guest" ? access.data : null;
  if (profile.isPending)
    return <LoadingSkeleton variant="editor" label="Loading settings" />;
  if (profile.error)
    return (
      <div className="p-6 space-y-3">
        <p role="alert" className="type-body text-destructive">
          {profile.error.message}
        </p>
        <Button variant="outline" onClick={() => void profile.refetch()}>
          Try again
        </Button>
      </div>
    );
  return (
    <div className="w-full max-w-3xl space-y-8 p-6">
      <header className="space-y-2">
        <h1 className="type-page-title">Settings</h1>
        <p className="type-body text-muted-foreground">
          Your profile and account.
        </p>
      </header>
      <ProfileForm profile={profile.data} />
      <PasswordForm />
      {guest && (
        <section className="space-y-4 rounded-lg border p-4">
          <h2 className="type-title">Guest access</h2>
          <p className="type-body text-muted-foreground">
            {guest.expiresAt
              ? `Available until ${new Date(guest.expiresAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.`
              : "Your access is managed by Orbital."}
          </p>
          <dl className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ["orbChats", "Orb chats"],
                ["orbMessages", "Orb messages"],
                ["pages", "Pages created"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <dt className="type-caption text-muted-foreground">{label}</dt>
                <dd className="type-title mt-1">
                  {guest.usage[key]} / {guest.limits[key]}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
function ProfileForm({ profile }: { profile: Profile }) {
  const cache = useQueryClient();
  const [name, setName] = useState(profile.name);
  const [image, setImage] = useState(profile.image ?? "/avatars/rocket.svg");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    setSaved(false);
    try {
      await accessApi("/settings", "PATCH", { name: name.trim(), image });
      await authClient.getSession({ fetchOptions: { cache: "no-store" } });
      await cache.invalidateQueries({ queryKey: ["settings"] });
      setSaved(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to save your profile.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="space-y-4 rounded-lg border p-4">
      <h2 className="type-title">Profile</h2>
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="space-y-4">
          <Field>
            <FieldLabel htmlFor="profile-name">Full name</FieldLabel>
            <Input
              id="profile-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setSaved(false);
              }}
              required
              maxLength={160}
              autoComplete="name"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="profile-email">Email</FieldLabel>
            <Input
              id="profile-email"
              type="email"
              value={profile.email}
              readOnly
              aria-describedby="profile-email-help"
            />
            <FieldDescription id="profile-email-help">
              Your email is your platform username.
            </FieldDescription>
          </Field>
          <Field>
            <span className="type-label">Profile image</span>
            <div
              role="group"
              aria-label="Profile image"
              className="grid max-w-sm grid-cols-5 gap-2"
            >
              {orbitalAvatars.map((avatar) => (
                <Button
                  key={avatar}
                  type="button"
                  variant={
                    image === `/avatars/${avatar}.svg` ? "secondary" : "ghost"
                  }
                  className="h-12 p-1"
                  aria-label={`${avatar} avatar`}
                  aria-pressed={image === `/avatars/${avatar}.svg`}
                  onClick={() => {
                    setImage(`/avatars/${avatar}.svg`);
                    setSaved(false);
                  }}
                >
                  <ProfileAvatar
                    name={avatar}
                    image={`/avatars/${avatar}.svg`}
                  />
                </Button>
              ))}
            </div>
          </Field>
          {error && (
            <p role="alert" className="type-body text-destructive">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="type-body text-muted-foreground">
              Profile saved.
            </p>
          )}
          <Button type="submit">
            {pending && <OrbitalLoader className="size-4" />}Save profile
          </Button>
        </fieldset>
      </form>
    </section>
  );
}
function PasswordForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.get("newPassword") !== data.get("confirmPassword")) {
      setError("The new passwords do not match.");
      return;
    }
    setPending(true);
    setError("");
    setSaved(false);
    try {
      await accessApi("/access/password", "POST", {
        currentPassword: data.get("currentPassword"),
        newPassword: data.get("newPassword"),
      });
      form.reset();
      setSaved(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to change your password.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="space-y-4 rounded-lg border p-4">
      <h2 className="type-title">Password</h2>
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="space-y-4">
          {(
            [
              ["currentPassword", "Current password"],
              ["newPassword", "New password"],
              ["confirmPassword", "Confirm new password"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key}>
              <FieldLabel htmlFor={`settings-${key}`}>{label}</FieldLabel>
              <Input
                id={`settings-${key}`}
                name={key}
                type="password"
                autoComplete={
                  key === "currentPassword"
                    ? "current-password"
                    : "new-password"
                }
                minLength={key === "currentPassword" ? undefined : 8}
                maxLength={128}
                required
              />
            </Field>
          ))}
          <FieldDescription>
            Use 8–128 characters for your new password.
          </FieldDescription>
          {error && (
            <p role="alert" className="type-body text-destructive">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="type-body text-muted-foreground">
              Password changed.
            </p>
          )}
          <Button type="submit">
            {pending && <OrbitalLoader className="size-4" />}Change password
          </Button>
        </fieldset>
      </form>
    </section>
  );
}
