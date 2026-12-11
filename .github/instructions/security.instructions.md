---
applyTo: '**'
---
# Security Rules

- Treat user input, uploaded files, external responses, and AI-generated content as untrusted.
- Enforce authentication and authorization on the server; frontend visibility is never an authorization control.
- Validate and normalize input at system boundaries.
- Use parameterized queries or safe ORM operations; never concatenate untrusted input into SQL.
- Protect against XSS, CSRF, injection, insecure direct object references, and unsafe file handling.
- Never expose secrets, credentials, private keys, or sensitive user data in source code, logs, or responses.
- Never read `.env` files. Validate file type, size, and storage destination for uploads.
- Minimize personal data sent to external AI services; follow approved privacy and data-retention requirements.
- Apply least privilege to application users, database accounts, and integrations.
- Do not weaken authentication, authorization, validation, or security controls to make tests pass.
- Do not perform destructive or production-sensitive operations without explicit authorization.
