# Mavie Learning Maps: Node.js server + static frontend
FROM node:22-alpine

WORKDIR /app

# Install production dependencies first so this layer is cached between code changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Application files (.env, node_modules and other junk are excluded by .dockerignore)
COPY server.js index.html ./
COPY build-mavie.js mavie_v5.svg addons-loader.js safe-errors.js ./
COPY css ./css
COPY js ./js
COPY auth ./auth
COPY db ./db
COPY scripts ./scripts
COPY authpages ./authpages
COPY addons ./addons
ENV NODE_ENV=production \
    PORT=9090

EXPOSE 9090

# Run as the unprivileged "node" user that ships with the official image
USER node

CMD ["node", "server.js"]