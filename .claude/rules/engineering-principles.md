# Engineering Principles

These principles apply to all implementation and technical work
in this project.

## 1. Scope Discipline

- Implement only the requirements within the assigned task.
- Do not expand the scope without a clear reason and approval
  from the Main Session.
- Do not add unrelated features or improvements.
- Do not refactor unrelated code.
- Do not modify unrelated modules or files.
- Preserve existing behavior unless the requirement explicitly
  requires a behavior change.

## 2. Simplicity First

- Prefer the simplest solution that fully satisfies the requirement.
- Prefer existing project capabilities over additional abstractions.
- Reuse existing implementations when appropriate.
- Keep changes focused and incremental.
- Avoid speculative solutions for hypothetical future requirements.
- Do not optimize for scale without a demonstrated requirement.

## 3. Avoid Unnecessary Complexity

Do not introduce the following without a concrete justification:

- Additional architecture layers.
- Unnecessary interfaces or base classes.
- Unnecessary services, managers, factories, or providers.
- Generic frameworks for a single use case.
- Duplicate modules or parallel implementations.
- Unnecessary design patterns.
- New dependencies or third-party libraries.
- Extra configuration or environment variables.
- Unnecessary folders, files, or abstractions.
- Infrastructure that is not required by the current system.

Do not introduce a pattern simply because it is commonly used
in other projects.

An abstraction is justified only when it solves an actual problem
that cannot be reasonably addressed by the existing implementation.

## 4. Inspect Before Changing

Before implementing:

1. Understand the assigned requirement.
2. Inspect the relevant existing implementation.
3. Identify reusable components and existing conventions.
4. Check relevant dependencies and integrations.
5. Identify the smallest sufficient change.

Do not assume that functionality is missing before inspecting
the repository.

## 5. Change Management

- Avoid broad rewrites when focused changes are sufficient.
- Avoid changing public APIs or data contracts unnecessarily.
- Do not silently change business behavior.
- Do not silently introduce breaking changes.
- Do not remove existing functionality without approval.
- Consider compatibility and side effects of necessary changes.

When a broader architectural or cross-module change is necessary:

1. Explain the problem with the current approach.
2. Describe the additional change required.
3. Explain its impact and trade-offs.
4. Report it to the Main Session before expanding the scope.

## 6. Quality and Verification

- Follow established project conventions.
- Write tests relevant to the changed behavior.
- Preserve existing tests.
- Do not bypass validation or security controls to make tests pass.
- Run relevant checks when implementation changes require them.
- Report actual results.
- Distinguish verified behavior from assumptions.

## 7. Maintainability

Prefer code that is:

- Easy to understand.
- Consistent with the existing codebase.
- Focused on a clear responsibility.
- Straightforward to test.
- Straightforward to modify.

Do not optimize for abstraction or theoretical reusability
at the expense of clarity.

## 8. Completion Principle

A task is complete when its approved requirements are satisfied
and the relevant behavior has been verified.

More code, more files, more abstractions, or more design patterns
do not make an implementation better.
