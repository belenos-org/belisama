# Security policy

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

belisama has no public repository yet. Once it has one, report problems through the private vulnerability reporting of its host (for example the repository's **Security** tab, **Report a vulnerability**), so that only the maintainer can read the report. Until then, contact the maintainer privately.

Please include:

- the affected package and version (or commit);
- what an attacker can do, and under which conditions;
- the smallest reproduction you have (a document, a paste payload, a suggestion payload).

Never send tokens, credentials or personal data in a report. Use placeholders.

## Supported versions

belisama is pre-alpha and no version is published. Until `1.0`, fixes land on `main` and in the next release only.

## Scope

In scope:

- the code in this repository and its future published packages;
- its handling of untrusted content: pasted HTML, imported Markdown, loaded JSON documents, suggestion payloads (including AI output), link targets and embed references;
- any way to make the library execute script, inject raw HTML, or start a network request on its own.

Out of scope:

- the host application: its storage, uploads, authentication, AI provider, transcription service and embed policy;
- issues of third-party dependencies, unless belisama uses them unsafely. Report those to their maintainers.
