FROM node:24-alpine
WORKDIR /app
COPY servidor ./servidor
COPY publico ./publico
RUN mkdir -p /dados && chown node:node /dados
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DADOS=/dados
USER node
VOLUME /dados
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s CMD node -e "fetch('http://127.0.0.1:3000/api/saude').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "servidor/server.js"]
