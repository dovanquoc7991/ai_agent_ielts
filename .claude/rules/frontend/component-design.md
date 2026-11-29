---
paths:
  - "frontend/**/*.{jsx,tsx}"
  - "mobile/**/*.{jsx,tsx}"
  - "shared/**/*.{jsx,tsx}"
---

# Component Design Rules

- Give each component a clear responsibility and a well-defined public interface.
- Prefer composition and small focused components over large components with many conditional branches.
- Keep props explicit, predictable, and appropriately typed.
- Define controlled and uncontrolled behavior clearly when designing input components.
- Separate reusable UI primitives from feature-specific components.
- Keep data access and business operations out of generic presentation components.
- Avoid excessive boolean props, deeply coupled components, and overly generic abstractions.
- Reuse design tokens and established UI patterns.
- Extract a component when reuse, complexity, or independent testing justifies it; do not abstract solely for the sake of abstraction.
