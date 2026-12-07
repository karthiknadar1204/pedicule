"use client";

import type { authClient } from "@/auth/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

type Profile = Pick<typeof authClient.$Infer.Session.user, "name" | "image">;

export function UserAvatar({
  user,
  className,
}: {
  user: Profile;
  className?: string;
}) {
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join("")
    .toUpperCase();

  return (
    <Avatar className={className} aria-hidden="true">
      {user.image && (
        <AvatarImage src={user.image} alt="" referrerPolicy="no-referrer" />
      )}
      <AvatarFallback>{initials || "U"}</AvatarFallback>
    </Avatar>
  );
}
