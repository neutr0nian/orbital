import { jsonRequest } from "@/lib/http";
export type PageRole = "owner" | "editor" | "viewer";
export type Page = {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  role: PageRole;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type Shares = {
  users: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    role: "editor" | "viewer";
  }[];
  teams: { id: string; name: string; role: "editor" | "viewer" }[];
};
export function pagesApi<T>(
  path = "",
  method = "GET",
  body?: unknown,
): Promise<T> {
  return jsonRequest<T>(`/pages${path}`, method, body);
}
