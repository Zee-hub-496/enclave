FROM node:22-alpine
WORKDIR /app
LABEL app=enclave
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js db.js push.js backup.js updates.js ./
COPY public ./public
RUN mkdir /data /backup && chown node:node /data /backup
USER node
ENV DB_PATH=/data/baithak.db PORT=3000
EXPOSE 3000
CMD ["node", "server.js"]
