---
paths:
  - "frontend/**/*"
  - "mobile/**/*"
  - "shared/**/*"
---

# Cross-Platform Reusability Rules

- Design web implementations so their business logic and component behavior can be adapted for future mobile applications.
- Separate domain logic, state transitions, and data operations from browser-specific presentation.
- Keep shared modules independent of DOM, window, localStorage, and other browser-only APIs.
- Isolate platform-specific capabilities behind clear interfaces or adapters when sharing logic.
- Reuse types, API contracts, validation schemas, domain logic, and design tokens where appropriate.
- Design components with explicit inputs, outputs, states, and interaction responsibilities.
- Consider responsive layouts, keyboard interaction, touch interaction, and different viewport sizes.
- Do not assume React Web components can be rendered directly by React Native.
- Allow platform-specific UI implementations while keeping business behavior consistent.
- Do not compromise web usability to imitate a future mobile interface.
