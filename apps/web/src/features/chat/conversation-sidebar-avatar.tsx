import { ProfileAvatar } from "@/components/profile-avatar";

export function ConversationSidebarAvatar({
  name,
  image,
}: {
  name: string;
  image?: string | null;
}) {
  return (
    <span className="inline-flex size-4 shrink-0 items-center justify-center [&>[data-slot=avatar]]:size-4">
      <ProfileAvatar name={name} image={image} size="sm" />
    </span>
  );
}
