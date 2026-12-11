---
applyTo: 'frontend/**, backend/**, mobile/**, shared/**, scripts/**'
---
# Engineering Principles

- Implement only the assigned requirements. Do not expand scope, add unrelated features, refactor unrelated code, or change behavior without a clear requirement and approval.
- Inspect relevant implementation, documentation, dependencies, and conventions before changing code. Identify the smallest sufficient change and reuse existing capabilities.
- Prefer the simplest solution that fully satisfies the requirement. Avoid speculative scale, unnecessary layers, interfaces, frameworks, patterns, dependencies, configuration, files, and abstractions.
- Do not silently change business behavior, public APIs, data contracts, or compatibility. If broader cross-module or architectural work is necessary, explain the need, impact, and trade-offs to the Orchestrator before expanding scope.
- Follow established conventions. Add or update tests for changed behavior, preserve existing tests, and never bypass validation or security controls to make checks pass.
- Run relevant checks and report actual results, distinguishing verified behavior from assumptions and unrun checks.
- Prefer code that is clear, focused, testable, maintainable, and straightforward to change. More code or abstraction is not inherently better.
