"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useDeleteAvatar, useUploadAvatar } from "@/hooks/use-me";
import {
  AVATAR_MAX_ZOOM,
  AVATAR_MIN_ZOOM,
  AVATAR_OUTPUT_SIZE,
  AVATAR_VIEWPORT_SIZE,
  clampCrop,
  cropDrawRect,
  drawnSize,
  type AvatarCrop,
} from "@/lib/avatar-crop";

const ACCEPT = "image/jpeg,image/png,image/webp";

function initialsFrom(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

async function cropToJpeg(image: HTMLImageElement, crop: AvatarCrop): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_OUTPUT_SIZE;
  canvas.height = AVATAR_OUTPUT_SIZE;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Could not crop that photo");
  }
  const rect = cropDrawRect(image.naturalWidth, image.naturalHeight, crop);
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) {
    throw new Error("Could not crop that photo");
  }
  return blob;
}

export function ProfilePicUploader({
  image,
  name,
  disabled = false,
}: {
  image: string | null;
  name: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const upload = useUploadAvatar();
  const remove = useDeleteAvatar();
  const [source, setSource] = useState<string | null>(null);
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [crop, setCrop] = useState<AvatarCrop>({ zoom: 1, offsetX: 0, offsetY: 0 });
  const [error, setError] = useState<string | null>(null);
  const drawn = drawnSize(natural.width, natural.height, AVATAR_VIEWPORT_SIZE, crop.zoom);

  useEffect(() => {
    return () => {
      if (source) {
        URL.revokeObjectURL(source);
      }
    };
  }, [source]);

  function closeCropper() {
    setSource(null);
    setNatural({ width: 0, height: 0 });
    setCrop({ zoom: 1, offsetX: 0, offsetY: 0 });
    setError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  function onFile(file: File | undefined) {
    if (!file) {
      return;
    }
    if (!ACCEPT.split(",").includes(file.type)) {
      setError("Photo must be a JPEG, PNG, or WebP image");
      return;
    }
    setError(null);
    setCrop({ zoom: 1, offsetX: 0, offsetY: 0 });
    setSource(URL.createObjectURL(file));
  }

  function updateCrop(next: AvatarCrop) {
    setCrop(clampCrop(next, natural.width, natural.height));
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, offsetX: crop.offsetX, offsetY: crop.offsetY };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) {
      return;
    }
    updateCrop({
      zoom: crop.zoom,
      offsetX: dragRef.current.offsetX + (event.clientX - dragRef.current.x),
      offsetY: dragRef.current.offsetY + (event.clientY - dragRef.current.y),
    });
  }

  function onPointerUp() {
    dragRef.current = null;
  }

  async function onSave() {
    const imageEl = imageRef.current;
    if (!imageEl) {
      return;
    }
    try {
      const blob = await cropToJpeg(imageEl, crop);
      await upload.mutateAsync(blob);
      closeCropper();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save that photo");
    }
  }

  return (
    <>
      <Item variant="outline">
        <ItemMedia>
          <Avatar className="size-14" size="lg">
            {image ? <AvatarImage src={image} alt="" /> : null}
            <AvatarFallback>{initialsFrom(name) || "A"}</AvatarFallback>
          </Avatar>
        </ItemMedia>
        <ItemContent>
          <ItemTitle>Avatar</ItemTitle>
          <ItemDescription>This photo is shown as your profile picture.</ItemDescription>
        </ItemContent>
        <ItemActions>
          <input
            ref={inputRef}
            id="avatar-file"
            type="file"
            accept={ACCEPT}
            className="sr-only"
            disabled={disabled || upload.isPending}
            onChange={(event) => onFile(event.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            disabled={disabled || upload.isPending || remove.isPending}
            onClick={() => inputRef.current?.click()}
          >
            Change photo
          </Button>
          {image ? (
            <Button
              type="button"
              variant="ghost"
              disabled={disabled || upload.isPending || remove.isPending}
              onClick={() => void remove.mutateAsync()}
            >
              Remove
            </Button>
          ) : null}
        </ItemActions>
      </Item>
      {disabled ? (
        <p className="text-sm text-muted-foreground">A signed-in account is required to save a photo.</p>
      ) : null}
      {error && !source ? <p className="text-sm text-destructive">{error}</p> : null}
      {remove.isError ? <p className="text-sm text-destructive">{remove.error.message}</p> : null}
      <Dialog open={Boolean(source)} onOpenChange={(open) => (!open ? closeCropper() : undefined)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Adjust photo</DialogTitle>
            <DialogDescription>Drag to shift the photo and use the slider to scale it inside the circle.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            <div
              className="relative size-64 cursor-grab overflow-hidden rounded-full bg-muted active:cursor-grabbing"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {source ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  ref={imageRef}
                  src={source}
                  alt=""
                  draggable={false}
                  className="absolute max-w-none select-none"
                  style={{
                    width: drawn.width || AVATAR_VIEWPORT_SIZE,
                    height: drawn.height || AVATAR_VIEWPORT_SIZE,
                    left: AVATAR_VIEWPORT_SIZE / 2 + crop.offsetX - (drawn.width || AVATAR_VIEWPORT_SIZE) / 2,
                    top: AVATAR_VIEWPORT_SIZE / 2 + crop.offsetY - (drawn.height || AVATAR_VIEWPORT_SIZE) / 2,
                  }}
                  onLoad={(event) => {
                    const next = {
                      width: event.currentTarget.naturalWidth,
                      height: event.currentTarget.naturalHeight,
                    };
                    setNatural(next);
                    setCrop({ zoom: 1, offsetX: 0, offsetY: 0 });
                  }}
                />
              ) : null}
            </div>
            <div className="flex w-full flex-col gap-1.5">
              <Label htmlFor="avatar-zoom">Scale</Label>
              <Slider
                id="avatar-zoom"
                min={AVATAR_MIN_ZOOM}
                max={AVATAR_MAX_ZOOM}
                step={0.01}
                value={[crop.zoom]}
                onValueChange={(value) => updateCrop({ ...crop, zoom: value[0] ?? 1 })}
              />
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeCropper}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void onSave()} disabled={upload.isPending || !natural.width}>
              Save photo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
