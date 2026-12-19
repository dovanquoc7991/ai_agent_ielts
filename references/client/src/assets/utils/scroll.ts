type ScrollTargetOptions = {
  behavior?: ScrollBehavior;
  offset?: number;
  containerSelectors?: string;
};

export const scrollElementWithinContainer = (
  target: HTMLElement,
  {
    behavior = "smooth",
    offset = 96,
    containerSelectors = ".left-panel, .right-panel, .listening-right-panel, .listening-split-left, .notes-panel__body",
  }: ScrollTargetOptions = {}
) => {
  const scrollContainer = target.closest<HTMLElement>(containerSelectors);

  if (!scrollContainer) {
    target.scrollIntoView({ behavior, block: "start", inline: "nearest" });
    return;
  }

  const containerRect = scrollContainer.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const nextTop = scrollContainer.scrollTop + (targetRect.top - containerRect.top) - offset;

  scrollContainer.scrollTo({
    top: Math.max(0, nextTop),
    behavior,
  });
};
