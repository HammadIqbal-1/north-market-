import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-coral text-on-coral hover:bg-coral/90",
        secondary: "border border-border bg-surface text-ink hover:bg-sand",
        light: "bg-coral text-on-coral hover:bg-coral/90",
        outlineLight: "border border-chrome-foreground/40 text-chrome-foreground hover:bg-chrome-foreground/10",
        danger: "bg-maple text-on-accent hover:bg-maple/90",
      },
      size: { sm: "h-9 px-3 text-sm", md: "h-11 px-4 text-[15px]", lg: "h-12 px-5 text-base" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Variants = VariantProps<typeof button>;

export const Button = ({ variant, size, className, ...p }: ComponentProps<"button"> & Variants) => (
  <button className={cn(button({ variant, size }), className)} {...p} />
);

export const ButtonLink = ({ variant, size, className, ...p }: ComponentProps<typeof Link> & Variants) => (
  <Link className={cn(button({ variant, size }), className)} {...p} />
);
