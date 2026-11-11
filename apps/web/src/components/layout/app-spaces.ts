import { OrbIcon } from "@/components/orb-icon";
import { CalendarDays, House, Phone, Sailboat, SquareText } from "lucide-react";

export const spaces = [
  { id: "home", name: "Home", to: "/", icon: House },
  { id: "orb", name: "Orb", to: "/chat", icon: OrbIcon },
  { id: "pages", name: "Pages", to: "/pages", icon: SquareText },
  { id: "sprints", name: "Sprints", to: "/sprints/board", icon: Sailboat },
  { id: "calendar", name: "Calendar", to: "/calendar", icon: CalendarDays },
  { id: "calls", name: "Calls", to: "/calls", icon: Phone },
] as const;
