import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { defaultAvatar } from "@teamspace/shared";
import { OrbitalMark as Orbit } from "./orbital-mark";
export function ProfileAvatar({
  name,
  image,
  size = "default",
  showNameOnHover = false,
}: {
  name: string;
  image?: string | null;
  size?: "sm" | "default" | "lg";
  showNameOnHover?: boolean;
}) {
  const avatar = (
    <Avatar size={size} aria-hidden="true">
      <AvatarImage src={image || defaultAvatar(name)} alt="" />
      <AvatarFallback>
        <Orbit className="size-4" />
      </AvatarFallback>
    </Avatar>
  );
  return showNameOnHover ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className="inline-flex shrink-0 rounded-full"
            tabIndex={0}
            role="img"
            aria-label={name}
          />
        }
      >
        {avatar}
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  ) : (
    avatar
  );
}
