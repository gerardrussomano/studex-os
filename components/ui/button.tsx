import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Button spec (brand/studex/components/Button.md):
 * primary = navy fill, hover navy-900 — one per view;
 * ghost = line-strong border, navy-ink text, fills bottom-up with navy on hover;
 * light / outline-light only on navy grounds. Labels start with a verb.
 */
export const buttonVariants = cva(
  [
    "group/button inline-flex items-center justify-center gap-[0.65em] rounded-md border font-sans font-semibold leading-[1.2]",
    "whitespace-nowrap select-none transition-[background-color,background-size,border-color,color] duration-300 ease-brand",
    "disabled:opacity-55 aria-disabled:opacity-55 [&_.arrow-icon]:transition-transform [&_.arrow-icon]:duration-250 [&_.arrow-icon]:ease-brand",
    "hover:[&_.arrow-icon]:translate-x-[2px] hover:[&_.arrow-icon]:-translate-y-[2px]",
  ],
  {
    variants: {
      variant: {
        primary: "border-navy bg-navy text-white hover:border-navy-900 hover:bg-navy-900",
        ghost:
          "border-line-strong bg-transparent bg-[linear-gradient(var(--navy),var(--navy))] bg-[length:100%_0] bg-[position:0_100%] bg-no-repeat text-navy-ink hover:border-navy hover:bg-[length:100%_100%] hover:text-white",
        light: "border-white bg-white text-navy-ink hover:border-sky-50 hover:bg-sky-50",
        "outline-light":
          "border-on-dark-muted bg-transparent bg-[linear-gradient(var(--white),var(--white))] bg-[length:100%_0] bg-[position:0_100%] bg-no-repeat text-white hover:border-white hover:bg-[length:100%_100%] hover:text-navy-ink",
        /** Text-only action inside rows and toolbars (e.g. "Editar"). */
        quiet: "border-transparent bg-transparent text-navy-ink underline-offset-4 hover:underline",
        danger:
          "border-line-strong bg-transparent text-status-error hover:border-status-error hover:bg-status-error-50",
      },
      size: {
        md: "px-[22px] py-[15px] text-base",
        sm: "px-4 py-2.5 text-[0.94rem]",
        icon: "size-11 p-0",
      },
      block: { true: "w-full" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, block, asChild, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, block }), className)}
      {...(asChild ? {} : { type: type ?? "button" })}
      {...props}
    />
  );
}
