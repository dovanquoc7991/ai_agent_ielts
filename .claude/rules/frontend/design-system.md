---
paths:
  - "frontend/**/*.{css,scss,sass,less,jsx,tsx}"
  - "mobile/**/*.{css,scss,sass,less,jsx,tsx}"
  - "shared/design-tokens/**/*"
  - "docs/design-system/**/*"
---

# Design System Rules

- Use shared design tokens as the source of truth for colors, typography, spacing, radius, and other design values.
- Prefer semantic tokens over repeated hard-coded visual values.
- Add or modify tokens centrally rather than introducing inconsistent local values.
- Follow established typography, spacing, layout, and component-state conventions.
- Support responsive layouts without compromising the intended web experience.
- Keep themes and platform-specific presentation separate from shared token definitions where appropriate.
- Avoid arbitrary inline styles when an existing design-system solution is available.
