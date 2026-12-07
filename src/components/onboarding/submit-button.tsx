"use client";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { IconLoader2 } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";

export function SubmitButton({
  children,
  pendingLabel = "Saving…",
  disabled,
  ...props
}: ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      {...props}
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending}
    >
      {pending && (
        <IconLoader2 className="animate-spin" size={16} aria-hidden="true" />
      )}
      <span aria-live="polite">{pending ? pendingLabel : children}</span>
    </Button>
  );
}
