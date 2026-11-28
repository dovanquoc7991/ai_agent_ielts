---
paths:
  - "frontend/**/*.{js,jsx,ts,tsx}"
---

# React Rules

- Follow the React version, project structure, and conventions already established in frontend/.
- Prefer functional components and React Hooks.
- Keep components focused; extract logic when it improves readability or reuse.
- Keep state as close as practical to the components that use it.
- Use the project's established routing, data-fetching, and state-management solutions.
- Do not perform side effects or data fetching during render.
- Handle loading, empty, error, and success states where applicable.
- Use stable keys when rendering collections.
- Avoid unnecessary effects, duplicated state, and premature memoization.
- Keep business rules out of presentation components.
- Follow the project's existing JavaScript or TypeScript convention; do not migrate languages without approval.
