# Security policy

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Report problems through GitHub's private vulnerability reporting: open the [**Security** tab of `belenos-org/belisama`](https://github.com/belenos-org/belisama/security) and choose **Report a vulnerability**, so that only the maintainers can read the report.

Please include:

- the affected package and version (or commit);
- what an attacker can do, and under which conditions;
- the smallest reproduction you have (a document, a paste payload, a suggestion payload).

Never send tokens, credentials or personal data in a report. Use placeholders.

## Supported versions

belisama is pre-alpha (`0.x`). Until `1.0`, only the latest published version is supported: fixes land on `main` and in the next release only.

## Scope

In scope:

- the code in this repository and its future published packages;
- its handling of untrusted content: pasted HTML, imported Markdown, loaded JSON documents, suggestion payloads (including AI output), link targets and embed references;
- any way to make the library execute script, inject raw HTML, or start a network request on its own.

Out of scope:

- the host application: its storage, uploads, authentication, AI provider, transcription service and embed policy;
- issues of third-party dependencies, unless belisama uses them unsafely. Report those to their maintainers.
