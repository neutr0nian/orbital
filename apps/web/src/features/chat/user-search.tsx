import { OrbitalLoader } from "@/components/loading";
import { ProfileAvatar } from "@/components/profile-avatar";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "./api";
export type SearchPerson = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};
type Person = SearchPerson;
export function UserSearch({
  id,
  name = "email",
  exclude = [],
  onSelect,
  required = true,
}: {
  id: string;
  name?: string;
  exclude?: string[];
  onSelect?: (person: SearchPerson) => void;
  required?: boolean;
}) {
  const [value, setValue] = useState("");
  const [query, setQuery] = useState("");
  const normalized = value.trim().toLowerCase();
  useEffect(() => {
    const timer = setTimeout(() => setQuery(normalized), 200);
    return () => clearTimeout(timer);
  }, [normalized]);
  const people = useQuery({
    queryKey: ["chat", "users", query],
    queryFn: ({ signal }) =>
      api<Person[]>(
        `/users?q=${encodeURIComponent(query)}`,
        "GET",
        undefined,
        signal,
      ),
    enabled: query.length > 0,
    staleTime: 30000,
    retry: 1,
  });
  const items =
    query === normalized
      ? (people.data ?? []).filter((person) => !exclude.includes(person.id))
      : [];
  return (
    <div className="space-y-2">
      <input type="hidden" name={name} value={value.trim()} />
      <Combobox
        items={items}
        filter={null}
        inputValue={value}
        onInputValueChange={setValue}
        itemToStringLabel={(person: Person) => person.email}
        onValueChange={(person: Person | null) => {
          if (person) {
            setValue(onSelect ? "" : person.email);
            onSelect?.(person);
          }
        }}
      >
        <ComboboxInput
          id={id}
          type="email"
          autoComplete="off"
          required={required}
          maxLength={254}
          showTrigger={false}
          placeholder="Search by email…"
          className="w-full"
          aria-describedby={`${id}-hint`}
        />
        <ComboboxContent>
          <ComboboxEmpty>
            {!normalized ? (
              "Type an email to find someone."
            ) : people.isFetching || query !== normalized ? (
              <OrbitalLoader className="size-5" label="Searching users" />
            ) : people.isError ? (
              "Unable to search. Try again."
            ) : (
              "No users found."
            )}
          </ComboboxEmpty>
          <ComboboxList>
            {(person: Person) => (
              <ComboboxItem key={person.id} value={person}>
                <ProfileAvatar name={person.name} image={person.image} />
                <span className="min-w-0">
                  <span className="type-label block truncate">
                    {person.name}
                  </span>
                  <span className="type-caption block truncate text-muted-foreground">
                    {person.email}
                  </span>
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <p id={`${id}-hint`} className="type-caption text-muted-foreground">
        Their email address is their username.
      </p>
    </div>
  );
}
