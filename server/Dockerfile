FROM node:22-slim
WORKDIR /srv
COPY package.json ./
COPY src ./src
RUN mkdir -p /data && chown node /data
ENV DATA_DIR=/data NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node","src/index.mjs"]
