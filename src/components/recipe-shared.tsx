"use client";

import { ExternalLink } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FAVORITE_IMAGE_ACCEPT } from "@/lib/favorite-image";

export function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function servingsLabel(count: number) {
  return `${count} ${count === 1 ? "serving" : "servings"}`;
}

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function RecipePhoto({ src, alt, className }: { src: string; alt: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} />;
}

export function PhotoPicker({
  children,
  multiple = false,
  disabled = false,
  label,
  onPick,
}: {
  children: ReactNode;
  multiple?: boolean;
  disabled?: boolean;
  label: string;
  onPick: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={FAVORITE_IMAGE_ACCEPT}
        multiple={multiple}
        aria-label={label}
        className="sr-only"
        tabIndex={-1}
        disabled={disabled}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) {
            onPick(files);
          }
        }}
      />
      <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}>
        {children}
      </Button>
    </>
  );
}

export function SourceLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-sm underline underline-offset-4"
    >
      {children}
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

export function SourcePhotos({ urls }: { urls: string[] }) {
  return (
    <div className="flex flex-col gap-3">
      {urls.map((url, index) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" title="Open full size">
          <RecipePhoto
            src={url}
            alt={`Original recipe, page ${index + 1}`}
            className="w-full rounded-lg border bg-white object-contain"
          />
        </a>
      ))}
    </div>
  );
}
