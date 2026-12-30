"use client";

import { useState, type ComponentProps } from "react";
import { initialsFrom, profileColorOrNull, textColorOn } from "@/lib/person-avatar";
import { cn } from "@/lib/utils";

/** A person's photo or initials. Their chosen color borders the photo, or fills and borders the initials. */
export function PersonAvatar({
  name,
  image,
  color,
  fallback = "?",
  borderWidth = 4,
  className,
  ...props
}: Omit<ComponentProps<"span">, "color" | "children"> & {
  name: string;
  image?: string | null;
  color?: string | null;
  fallback?: string;
  borderWidth?: number;
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const photo = image && image !== failedImage ? image : null;
  const tint = profileColorOrNull(color);
  const style = tint
    ? {
        border: `${borderWidth}px solid ${tint}`,
        ...(photo ? {} : { backgroundColor: tint, color: textColorOn(tint) }),
      }
    : undefined;

  return (
    <span
      data-slot="avatar"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm select-none",
        !tint && "border border-border bg-muted text-muted-foreground",
        tint && !photo && "font-medium",
        className,
      )}
      style={style}
      {...props}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          draggable={false}
          className="size-full object-cover"
          onError={() => setFailedImage(photo)}
        />
      ) : (
        <span aria-hidden>{initialsFrom(name) || fallback}</span>
      )}
    </span>
  );
}
