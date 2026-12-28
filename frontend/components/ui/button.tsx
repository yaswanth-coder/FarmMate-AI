import { cva } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
const styles = cva("btn", {
  variants: {
    variant: { primary: "primary", secondary: "secondary", danger: "danger" },
  },
  defaultVariants: { variant: "primary" },
});
export function Button({
  asChild,
  variant,
  className,
  ...props
}: React.ComponentProps<"button"> & {
  asChild?: boolean;
  variant?: "primary" | "secondary" | "danger";
}) {
  const Tag = asChild ? Slot : "button";
  return <Tag className={styles({ variant, className })} {...props} />;
}
