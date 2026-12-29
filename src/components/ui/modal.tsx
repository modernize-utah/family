"use client";

import { XIcon } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Size = "Fullscreen" | "Large" | "Normal" | "Small";
type Position = "Center" | "Right" | "Left";
type Animation = "None" | "Fade" | "SlideUp" | "SlideRight" | "SlideLeft" | "SlideBottom";

/** Each option accepts the capitalized name or its lowercase form. */
type Option<T extends string> = T | Lowercase<T>;

export type ModalSize = Option<Size>;
export type ModalPosition = Option<Position>;
export type ModalAnimation = Option<Animation>;
/** A CSS duration such as "0.5s" or "300ms", or a number of milliseconds. */
export type ModalAnimationDuration = `${number}s` | `${number}ms` | number;

const normalize = <T extends string>(value: T) => value.toLowerCase() as Lowercase<T>;

const WIDTHS: Record<Lowercase<Size>, string> = {
  fullscreen: "max-w-none sm:max-w-none",
  large: "max-w-3xl sm:max-w-3xl",
  normal: "max-w-lg sm:max-w-lg",
  small: "max-w-sm sm:max-w-sm",
};

const POSITIONS: Record<Lowercase<Position>, string> = {
  center: "top-1/2 left-1/2 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2",
  right: "inset-y-0 right-0 left-auto h-dvh w-full translate-x-0 translate-y-0 rounded-none",
  left: "inset-y-0 right-auto left-0 h-dvh w-full translate-x-0 translate-y-0 rounded-none",
};

const FULLSCREEN = "inset-0 h-dvh w-full translate-x-0 translate-y-0 rounded-none ring-0";

// Slides are named for the direction the modal travels as it opens.
// Closing plays the same motion in reverse.
const ANIMATIONS: Record<Lowercase<Animation>, string> = {
  none: "",
  fade: "data-open:fade-in-0 data-closed:fade-out-0",
  slideup: "[--tw-enter-translate-y:var(--modal-slide-y)] [--tw-exit-translate-y:var(--modal-slide-y)]",
  slideright:
    "[--tw-enter-translate-x:calc(var(--modal-slide-x)*-1)] [--tw-exit-translate-x:calc(var(--modal-slide-x)*-1)]",
  slideleft: "[--tw-enter-translate-x:var(--modal-slide-x)] [--tw-exit-translate-x:var(--modal-slide-x)]",
  slidebottom:
    "[--tw-enter-translate-y:calc(var(--modal-slide-y)*-1)] [--tw-exit-translate-y:calc(var(--modal-slide-y)*-1)]",
};

const MOTION = "motion-safe:data-open:animate-in motion-safe:data-closed:animate-out ease-out";

type ModalHeaderProps = Omit<React.ComponentProps<"div">, "title"> & {
  title: React.ReactNode;
  description?: React.ReactNode;
  titleClassName?: string;
};

type ModalContentProps = React.ComponentProps<"div"> & {
  /** Body text that also describes the modal to screen readers. Use it here or on ModalHeader. */
  description?: React.ReactNode;
};

type ModalFooterProps = React.ComponentProps<"div"> & {
  /** A message, such as an error or a confirmation, kept in view above the actions. */
  message?: React.ReactNode;
};

function ModalHeader({ title, description, titleClassName, className, children, ...props }: ModalHeaderProps) {
  return (
    <DialogHeader
      data-slot="modal-header"
      className={cn("shrink-0 gap-1.5 py-5 pr-14 pl-5 sm:pl-6", className)}
      {...props}
    >
      <DialogTitle className={cn("text-lg leading-snug font-semibold break-words", titleClassName)}>{title}</DialogTitle>
      {description ? <DialogDescription className="break-words">{description}</DialogDescription> : null}
      {children}
    </DialogHeader>
  );
}

function ModalContent({ description, className, children, ...props }: ModalContentProps) {
  return (
    <div
      data-slot="modal-content"
      className={cn(
        "-mt-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-5 pt-1 pb-5 *:shrink-0 sm:px-6",
        className,
      )}
      {...props}
    >
      {description ? <DialogDescription className="break-words">{description}</DialogDescription> : null}
      {children}
    </div>
  );
}

function ModalFooter({ className, message, children, ...props }: ModalFooterProps) {
  return (
    <DialogFooter
      data-slot="modal-footer"
      className={cn(
        "m-0 mt-auto shrink-0 flex-wrap items-center gap-2 rounded-none bg-transparent px-5 py-4 sm:px-6",
        className,
        // Footer actions are always right-aligned, at every screen width.
        "flex flex-row justify-end sm:flex-row sm:justify-end",
      )}
      {...props}
    >
      {message ? <div className="mb-1 flex basis-full flex-col gap-2 text-sm">{message}</div> : null}
      {children}
    </DialogFooter>
  );
}

type Slot<P, C extends (props: P) => React.ReactNode> = React.ReactElement<P, C>;

type ModalProps = Pick<
  React.ComponentProps<typeof DialogContent>,
  "onInteractOutside" | "onEscapeKeyDown" | "onOpenAutoFocus" | "onCloseAutoFocus" | "className"
> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  header: Slot<ModalHeaderProps, typeof ModalHeader>;
  content: Slot<ModalContentProps, typeof ModalContent>;
  footer?: Slot<ModalFooterProps, typeof ModalFooter> | null | false;
  size?: ModalSize;
  position?: ModalPosition;
  animation?: ModalAnimation;
  animationDuration?: ModalAnimationDuration;
  maskBackground?: boolean;
  /** Wraps the content and footer in one form, so a submit button in the footer submits it. */
  onSubmit?: React.FormEventHandler<HTMLFormElement>;
};

function assertSlot(name: string, slot: React.ReactElement, expected: unknown) {
  if (!React.isValidElement(slot) || slot.type !== expected) {
    throw new Error(`Modal ${name} must be a single <${(expected as { name: string }).name}> element.`);
  }
}

function Modal({
  open,
  onOpenChange,
  header,
  content,
  footer,
  size = "Normal",
  position = "Center",
  animation = "None",
  animationDuration = "0.5s",
  maskBackground = false,
  onSubmit,
  className,
  ...contentProps
}: ModalProps) {
  assertSlot("header", header, ModalHeader);
  assertSlot("content", content, ModalContent);
  if (footer) assertSlot("footer", footer, ModalFooter);

  const sizeKey = normalize(size);
  const positionKey = normalize(position);
  const animationKey = normalize(animation);
  const animated = animationKey !== "none";
  const fullscreen = sizeKey === "fullscreen";
  const centered = positionKey === "center" && !fullscreen;
  const duration = typeof animationDuration === "number" ? `${animationDuration}ms` : animationDuration;
  const timing = { "--tw-animation-duration": duration } as React.CSSProperties;
  const described = Boolean(header.props.description || content.props.description);

  const body = (
    <>
      {content}
      {footer || null}
    </>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        {...(described ? {} : { "aria-describedby": undefined })}
        {...contentProps}
        data-modal-size={sizeKey}
        data-modal-position={positionKey}
        data-modal-animation={animationKey}
        animated={false}
        showCloseButton={false}
        overlayProps={{
          ...{ "data-modal-mask": String(maskBackground) },
          className: maskBackground
            ? cn("bg-black/50", animated && `${MOTION} data-open:fade-in-0 data-closed:fade-out-0`)
            : "bg-transparent supports-backdrop-filter:backdrop-blur-none",
          style: timing,
        }}
        style={
          {
            ...timing,
            "--modal-slide-x": centered
              ? "calc(50vw + 50%)"
              : fullscreen ||
                  (positionKey === "right" && animationKey === "slideleft") ||
                  (positionKey === "left" && animationKey === "slideright")
                ? "100%"
                : "100vw",
            "--modal-slide-y": centered ? "calc(50vh + 50%)" : "100%",
          } as React.CSSProperties
        }
        className={cn(
          "flex flex-col gap-0 overflow-hidden p-0 text-base shadow-2xl",
          fullscreen ? FULLSCREEN : POSITIONS[positionKey],
          WIDTHS[sizeKey],
          animated && `${MOTION} ${ANIMATIONS[animationKey]}`,
          className,
        )}
      >
        {header}
        {onSubmit ? (
          <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
            {body}
          </form>
        ) : (
          body
        )}
        <DialogClose asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close"
            className="absolute top-4 right-3 text-muted-foreground sm:right-4"
          >
            <XIcon aria-hidden />
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}

export { Modal, ModalContent, ModalFooter, ModalHeader };
export type { ModalContentProps, ModalFooterProps, ModalHeaderProps, ModalProps };
