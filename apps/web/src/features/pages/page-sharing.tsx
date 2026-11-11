import { LoadingSkeleton } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { api as chatApi, type Conversation } from "@/features/chat/api";
import { UserSearch } from "@/features/chat/user-search";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useState, type FormEvent } from "react";
import { pagesApi, type Shares } from "./api";
export function PageShareDialog({
  id,
  open,
  onOpenChange,
}: {
  id: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Share page</DialogTitle>
          <DialogDescription>
            Only people you invite and members of shared Teams can access this
            page.
          </DialogDescription>
        </DialogHeader>
        {open && <Sharing id={id} />}
      </DialogContent>
    </Dialog>
  );
}
function RoleDropdown({
  value,
  onValueChange,
  disabled,
  id,
}: {
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={id}
        disabled={disabled}
        render={
          <Button type="button" variant="outline" aria-label="Access role" />
        }
      >
        {value === "editor" ? "Editor" : "Viewer"}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
          <DropdownMenuRadioItem value="viewer">Viewer</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="editor">Editor</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
function Sharing({ id }: { id: string }) {
  const cache = useQueryClient();
  const [role, setRole] = useState("viewer");
  const [kind, setKind] = useState<"user" | "team">("user");
  const shares = useQuery({
    queryKey: ["pages", id, "shares"],
    queryFn: () => pagesApi<Shares>(`/${id}/shares`),
  });
  const teams = useQuery({
    queryKey: ["chat", "conversations"],
    queryFn: () => chatApi<Conversation[]>("/conversations"),
  });
  const mutation = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: string;
      method: string;
      body?: unknown;
    }) => pagesApi(path, method, body),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["pages"] });
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    mutation.mutate({
      path: `/${id}/shares`,
      method: "POST",
      body:
        kind === "user"
          ? {
              kind,
              email: String(data.get("email")).trim(),
              role: data.get("role"),
            }
          : { kind, teamId: data.get("teamId"), role: data.get("role") },
    });
  }
  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={kind === "user" ? "secondary" : "ghost"}
          onClick={() => setKind("user")}
        >
          Person
        </Button>
        <Button
          size="sm"
          variant={kind === "team" ? "secondary" : "ghost"}
          onClick={() => setKind("team")}
        >
          Team
        </Button>
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={mutation.isPending} className="space-y-3">
          {kind === "user" ? (
            <div className="space-y-2">
              <label htmlFor="share-email" className="type-label">
                Person
              </label>
              <UserSearch id="share-email" />
            </div>
          ) : (
            <div className="space-y-2">
              <label htmlFor="share-team" className="type-label">
                Team
              </label>
              <NativeSelect
                id="share-team"
                name="teamId"
                required
                className="w-full"
              >
                <NativeSelectOption value="">
                  Choose one of your Teams
                </NativeSelectOption>
                {teams.data
                  ?.filter((team) => team.teamId)
                  .map((team) => (
                    <NativeSelectOption key={team.id} value={team.teamId!}>
                      {team.name}
                    </NativeSelectOption>
                  ))}
              </NativeSelect>
              {!teams.isPending && !teams.data?.some((team) => team.teamId) && (
                <p className="type-caption text-muted-foreground">
                  Join or create a Team in Conversations first.
                </p>
              )}
            </div>
          )}
          <div className="flex items-center gap-2">
            <label htmlFor="share-role" className="type-label">
              Access
            </label>
            <input type="hidden" name="role" value={role} />
            <RoleDropdown
              id="share-role"
              value={role}
              onValueChange={setRole}
              disabled={mutation.isPending}
            />
            <Button type="submit" className="ml-auto">
              Share
            </Button>
          </div>
        </fieldset>
      </form>
      {mutation.error && (
        <p role="alert" className="type-body text-destructive">
          {mutation.error.message}
        </p>
      )}
      {shares.error && (
        <p role="alert" className="type-body text-destructive">
          {shares.error.message}
        </p>
      )}
      <div className="space-y-2 border-t pt-4">
        <h3 className="type-title">People and Teams with access</h3>
        {shares.isPending ? (
          <LoadingSkeleton variant="list" label="Loading access" />
        ) : !shares.data?.users.length && !shares.data?.teams.length ? (
          <p className="type-body text-muted-foreground">
            Only you have access.
          </p>
        ) : null}
        {shares.data?.users.map((person) => (
          <div
            key={person.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <div className="flex min-w-0 items-center gap-2">
              <ProfileAvatar name={person.name} image={person.image} />
              <div className="min-w-0">
                <p className="type-label truncate">{person.name}</p>
                <p className="type-caption truncate text-muted-foreground">
                  {person.email}
                </p>
              </div>
            </div>
            <AccessRow
              kind="user"
              target={person.id}
              role={person.role}
              mutate={mutation.mutate}
              pending={mutation.isPending}
              id={id}
              email={person.email}
            />
          </div>
        ))}
        {shares.data?.teams.map((team) => (
          <div
            key={team.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <p className="type-label">{team.name}</p>
            <AccessRow
              kind="team"
              target={team.id}
              role={team.role}
              mutate={mutation.mutate}
              pending={mutation.isPending}
              id={id}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
function AccessRow({
  id,
  kind,
  target,
  role,
  mutate,
  pending,
  email,
}: {
  id: string;
  kind: "user" | "team";
  target: string;
  role: "viewer" | "editor";
  mutate: (input: { path: string; method: string; body?: unknown }) => void;
  pending: boolean;
  email?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <RoleDropdown
        value={role}
        disabled={pending}
        onValueChange={(value) =>
          mutate({
            path: `/${id}/shares`,
            method: "POST",
            body:
              kind === "user"
                ? { kind, email, role: value }
                : { kind, teamId: target, role: value },
          })
        }
      />
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          mutate({ path: `/${id}/shares/${kind}/${target}`, method: "DELETE" })
        }
      >
        Remove
      </Button>
    </div>
  );
}
