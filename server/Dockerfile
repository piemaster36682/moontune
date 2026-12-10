# Optional: build your own image instead of running the stock node image with the code mounted.
FROM node:22-alpine
WORKDIR /app
COPY server.js import.js ./
COPY public ./public
ENV PORT=4545 DATA_DIR=/data
EXPOSE 4545
CMD ["node", "server.js"]
