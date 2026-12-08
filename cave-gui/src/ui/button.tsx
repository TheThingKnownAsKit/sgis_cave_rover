import type { ButtonHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn";

const button = cva(
  "inline-flex items-center justify-center rounded-md font-semibold focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-cream disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-scarlet text-cream",
        outline: "border-2 border-cream bg-transparent text-cream",
        ghost: "bg-transparent text-cream hover:bg-line",
      },
      size: { md: "px-4 py-2", sm: "px-3 py-1 text-sm" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>;

export function Button({ className, variant, size, ...rest }: Props) {
  return <button className={cn(button({ variant, size }), className)} {...rest} />;
}
