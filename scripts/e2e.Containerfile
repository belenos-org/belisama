# SPDX-License-Identifier: CECILL-C
# The end-to-end image (ADR 0007, section 1): the pinned Node 22 image, whose digest lives in
# scripts/ci-local.sh only and comes as a build argument, plus Chromium and one font family from
# Debian main. The apt sources point to snapshot.debian.org at one fixed timestamp, so every build
# installs the same versions; changing Chromium is a change of this timestamp, recorded in facts.
# Built by `scripts/ci-local.sh install` (with network), run by the `e2e` stage with --network=none.
ARG NODE_IMAGE
FROM ${NODE_IMAGE}
RUN printf '%s\n' \
      'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/20261201T000000Z bookworm main' \
      'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian-security/20261201T000000Z bookworm-security main' \
      > /etc/apt/sources.list \
 && rm -f /etc/apt/sources.list.d/* \
 && printf '%s\n' 'Acquire::Retries "5";' 'Acquire::http::Timeout "60";' \
      > /etc/apt/apt.conf.d/80belisama-retries \
 && apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/* \
 && /usr/lib/chromium/chromium --version
USER node
