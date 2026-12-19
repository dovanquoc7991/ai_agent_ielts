import React from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";

type ToolbarTooltipButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tooltip: string;
};

const ToolbarTooltipButton = React.forwardRef<HTMLButtonElement, ToolbarTooltipButtonProps>(
  ({ tooltip, disabled, className, children, ...buttonProps }, ref) => {
    const button = (
      <button ref={ref} disabled={disabled} className={className} {...buttonProps}>
        {children}
      </button>
    );

    if (disabled) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex" aria-disabled="true">
              {button}
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom">{tooltip}</TooltipContent>
        </Tooltip>
      );
    }

    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="bottom">{tooltip}</TooltipContent>
      </Tooltip>
    );
  }
);

ToolbarTooltipButton.displayName = "ToolbarTooltipButton";

export default ToolbarTooltipButton;
