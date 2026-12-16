# Vapt-Vupt — imagem de produção (Render free)
FROM node:22-slim

WORKDIR /app

# Código + dependências (tsx é devDependency e é usado no start)
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]