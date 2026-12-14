ARG BASE_IMAGE=node:22-alpine
FROM ${BASE_IMAGE}

WORKDIR /app

COPY development/demo-mock-server/docker/package.json ./package.json
RUN npm install --omit=dev

COPY development/demo-mock-server ./development/demo-mock-server
COPY development/perf-ci/fixtures/web-cold-api.json ./development/perf-ci/fixtures/web-cold-api.json

ENV ONEKEY_MOCK_HOST=0.0.0.0
ENV ONEKEY_MOCK_PORT=18080

EXPOSE 18080

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:18080/__mock/state').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "development/demo-mock-server/index.js"]
