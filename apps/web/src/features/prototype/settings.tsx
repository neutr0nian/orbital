import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { orbitalAvatars } from "@teamspace/shared";
import { useDemo } from "./store";
import RepositorySettings from "./engineering/repositories";
export default function DemoSettings({ view }: { view: string }) {
  const { data, setData } = useDemo();
  if (view === "repositories") return <RepositorySettings />;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <h1 className="type-page-title">Your profile</h1>
      <>
        <Field>
          <FieldLabel htmlFor="profile-name">Full name</FieldLabel>
          <Input id="profile-name" value={data.people[0].name} readOnly />
        </Field>
        <Field>
          <FieldLabel htmlFor="profile-email">Email</FieldLabel>
          <Input id="profile-email" value={data.people[0].email} readOnly />
        </Field>
        <h2 className="type-section-title">Profile image</h2>
        <div className="flex flex-wrap gap-3">
          {orbitalAvatars.map((avatar) => (
            <button
              key={avatar}
              aria-label={`Use ${avatar} avatar`}
              aria-pressed={data.people[0].image === `/avatars/${avatar}.svg`}
              className="rounded-lg border p-2 aria-pressed:ring-2"
              onClick={() =>
                setData((current) => ({
                  ...current,
                  people: current.people.map((person, index) =>
                    index === 0
                      ? { ...person, image: `/avatars/${avatar}.svg` }
                      : person,
                  ),
                }))
              }
            >
              <img src={`/avatars/${avatar}.svg`} alt="" className="size-10" />
            </button>
          ))}
        </div>
      </>
    </div>
  );
}
