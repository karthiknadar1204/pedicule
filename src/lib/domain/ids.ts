type Id<Kind extends string> = string & { readonly __idKind: Kind };

export type UserId = Id<"user">;
export type WorkspaceId = Id<"workspace">;
export type ProjectId = Id<"project">;
export type ConnectionId = Id<"connection">;
export type JobId = Id<"job">;

export function isUserId(value: unknown): value is UserId {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export function parseUserId(value: unknown): UserId {
  if (!isUserId(value)) throw new Error("Invalid user ID.");
  return value;
}

export function isProjectId(value: unknown): value is ProjectId {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function parseProjectId(value: unknown): ProjectId {
  if (!isProjectId(value)) throw new Error("Invalid project ID.");
  return value;
}
