import { cn } from "@lib/utils"

function Skeleton({
  className,
  animated = true,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { animated?: boolean }) {
  return (
    <div
      className={cn(animated && "animate-pulse", "rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
